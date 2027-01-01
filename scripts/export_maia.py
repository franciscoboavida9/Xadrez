"""Exports the official Maia-3 5M checkpoint to the ONNX file used in the browser.

The policy head is all we need. The weights are stored as int8, which makes the
download about three times smaller. The script also writes reference predictions that the
TypeScript tests compare against.

Setup (Python 3.10+):  pip install torch onnx onnxruntime onnxscript chess numpy huggingface-hub
                       pip install git+https://github.com/CSSLab/maia3
Usage:                 python scripts/export_maia.py path/to/maia3-5m.pt
"""

import copy
import hashlib
import json
import sys
from collections import deque
from pathlib import Path
from types import SimpleNamespace

import chess
import onnx
import onnxruntime
import torch
from maia3.dataset import get_historical_tokens, get_legal_moves_mask, tokenize_board
from maia3.model_registry import MODEL_SPECS
from maia3.models import MAIA3Model
from maia3.utils import get_all_possible_moves, mirror_move
from onnxruntime.quantization import QuantType, quantize_dynamic

SHA256 = "ba14208b2992d85502f5fb501934abf6aaaeb355e9f3fdf90e326911f562524f"
ROOT = Path(__file__).resolve().parent.parent
# Must match MAIA_MODEL_FILE in packages/core/src/elo/maia.ts.
OUT = ROOT / "apps/web/public/models/maia3-5m.int8.onnx"
FIXTURE = ROOT / "packages/core/test/maia-reference.json"


class Policy(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, tokens, elo_self, elo_oppo):
        return self.model(tokens, elo_self, elo_oppo)[0]


class PlainAttention(torch.nn.Module):
    """Same maths as nn.MultiheadAttention, written with operations that export to ONNX."""

    def __init__(self, mha):
        super().__init__()
        self.mha = mha

    def forward(self, query, key, value, need_weights=False, attn_mask=None, **_):
        heads, size = self.mha.num_heads, self.mha.head_dim
        q, k, v = torch.nn.functional.linear(query, self.mha.in_proj_weight).chunk(3, dim=-1)
        q, k, v = (t.reshape(-1, 64, heads, size).transpose(1, 2) for t in (q, k, v))
        scores = q @ k.transpose(2, 3) / size**0.5 + attn_mask.reshape(-1, heads, 64, 64)
        out = (torch.softmax(scores, dim=-1) @ v).transpose(1, 2).reshape(-1, 64, heads * size)
        return self.mha.out_proj(out), None


def shrink(path):
    """Store the large weights as int8: a smaller download and less work, see CALIBRATION.md.

    The file in the repo was made this way from the earlier float16 export of the same model.
    """
    quantize_dynamic(
        path,
        path,
        weight_type=QuantType.QInt8,
        per_channel=True,
        op_types_to_quantize=["MatMul", "Gemm"],
    )
    # The export notes the source line of every step, with the folders of this computer.
    model = onnx.load(path)
    graph = model.graph
    for part in [model, graph, *graph.node, *graph.value_info, *graph.input, *graph.output]:
        part.ClearField("doc_string")
        part.ClearField("metadata_props")
    onnx.save(model, path)


def main():
    checkpoint = Path(sys.argv[1])
    digest = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    assert digest == SHA256, f"unexpected checkpoint {digest}"
    spec = next(s for s in MODEL_SPECS if s.name == "maia3-5m")
    cfg = SimpleNamespace(**spec.config)
    model = MAIA3Model(cfg).eval()
    state = torch.load(checkpoint, map_location="cpu", weights_only=True)
    state = state.get("model_state_dict", state)
    model.load_state_dict({k.replace("smolgen", "gab"): v for k, v in state.items()}, strict=True)
    original = Policy(copy.deepcopy(model)).eval()
    for block in model.transformer.layers:
        block.self_attn.mha = PlainAttention(block.self_attn.mha)
    policy = Policy(model).eval()

    OUT.parent.mkdir(parents=True, exist_ok=True)
    sample = (torch.zeros(2, 64, 96), torch.tensor([1000.0, 1500.0]), torch.tensor([1000.0, 1500.0]))
    batch = torch.export.Dim("batch", min=1, max=4096)
    torch.onnx.export(
        policy,
        sample,
        str(OUT),
        input_names=["tokens", "elo_self", "elo_oppo"],
        output_names=["logits"],
        dynamic_shapes=({0: batch}, {0: batch}, {0: batch}),
        opset_version=18,
        dynamo=True,
        external_data=False,
    )
    shrink(str(OUT))
    session = onnxruntime.InferenceSession(str(OUT), providers=["CPUExecutionProvider"])

    vocab = {m: i for i, m in enumerate(get_all_possible_moves())}
    line = "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Qb6 Qd2 Qxb2 Rb1 Qa3".split()
    board = chess.Board()
    history = deque([tokenize_board(board)], maxlen=8)
    cases, worst = [], 0.0
    for san in line:
        tokens = get_historical_tokens(history, cfg, 0.0, 0.0, 0.0, 0.0)[:, :96].unsqueeze(0)
        mask = get_legal_moves_mask(board, vocab)
        move = board.parse_san(san)
        uci = move.uci() if board.turn == chess.WHITE else mirror_move(move.uci())
        probs = []
        for elo in (800, 1500, 2200):
            elos = torch.tensor([float(elo)])
            with torch.no_grad():
                exact = original(tokens, elos, elos)[0]
            ours = torch.from_numpy(
                session.run(
                    None,
                    {"tokens": tokens.numpy(), "elo_self": elos.numpy(), "elo_oppo": elos.numpy()},
                )[0][0]
            )
            p = torch.softmax(exact.masked_fill(~mask, -torch.inf), 0)
            q = torch.softmax(ours.masked_fill(~mask, -torch.inf), 0)
            worst = max(worst, float((p - q).abs().max()))
            probs.append(round(float(p[vocab[uci]]), 5))
        cases.append({"san": san, "probs": probs})
        board.push(move)
        history.append(tokenize_board(board))
    print("largest probability difference vs PyTorch:", worst)
    # packages/core/test/maia.test.ts is stricter, about the moves that were played.
    assert worst < 0.1
    FIXTURE.write_text(json.dumps({"elos": [800, 1500, 2200], "moves": cases}) + "\n")
    print(OUT.stat().st_size / 1e6, "MB")


main()

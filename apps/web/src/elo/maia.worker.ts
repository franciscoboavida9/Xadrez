import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { MAIA_MODEL_FILE } from '@chess-review/core';

const MODEL_URL = `/models/${MAIA_MODEL_FILE}`;

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
// Threads would need cross-origin isolation, which would block avatars. Several workers do the job.
ort.env.wasm.numThreads = 1;

export interface MaiaRequest {
  id: number;
  tokens: Float32Array;
  elos: Float32Array;
  size: number;
}
export type MaiaResponse = { id: number } & ({ logits: Float32Array } | { error: string });

const session = ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'] });
session.catch(() => undefined);

addEventListener('message', async ({ data }: MessageEvent<MaiaRequest>) => {
  const { id, tokens, elos, size } = data;
  try {
    const elo = new ort.Tensor('float32', elos, [size]);
    const output = await (
      await session
    ).run({
      tokens: new ort.Tensor('float32', tokens, [size, 64, 96]),
      elo_self: elo,
      elo_oppo: elo,
    });
    const logits = output['logits']!.data as Float32Array;
    postMessage({ id, logits } satisfies MaiaResponse);
  } catch (error) {
    postMessage({ id, error: String(error) } satisfies MaiaResponse);
  }
});

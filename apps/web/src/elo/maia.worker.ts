import * as ort from 'onnxruntime-web/wasm';

// Threads would need cross-origin isolation, which would block avatars. Several workers do the job.
ort.env.wasm.numThreads = 1;

/** The model and the runtime, downloaded once by the page for every worker. */
export interface MaiaFiles {
  model: ArrayBuffer;
  wasm: ArrayBuffer;
}
export interface MaiaRequest {
  id: number;
  tokens: Float32Array;
  elos: Float32Array;
  size: number;
}
export type MaiaResponse = { id: number } & ({ logits: Float32Array } | { error: string });

let receive: (files: MaiaFiles) => void;
const session = new Promise<MaiaFiles>((resolve) => (receive = resolve)).then(({ model, wasm }) => {
  ort.env.wasm.wasmBinary = wasm;
  return ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
});
session.catch(() => undefined);

addEventListener('message', async ({ data }: MessageEvent<MaiaFiles | MaiaRequest>) => {
  if ('model' in data) return receive(data);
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

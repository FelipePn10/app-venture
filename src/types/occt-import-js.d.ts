// occt-import-js não traz tipos: só o que o visualizador 3D usa.
declare module "occt-import-js" {
  export interface OcctMesh {
    name?: string;
    color?: [number, number, number];
    attributes: { position: { array: number[] }; normal?: { array: number[] } };
    index: { array: number[] };
  }
  export interface OcctResultado { success: boolean; meshes: OcctMesh[] }
  export interface Occt {
    ReadStepFile(conteudo: Uint8Array, params: Record<string, unknown> | null): OcctResultado;
    ReadIgesFile(conteudo: Uint8Array, params: Record<string, unknown> | null): OcctResultado;
  }
  const occtimportjs: (opcoes?: { locateFile?: (arquivo: string) => string }) => Promise<Occt>;
  export default occtimportjs;
}

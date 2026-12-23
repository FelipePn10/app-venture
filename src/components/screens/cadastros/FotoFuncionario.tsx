import { useEffect, useRef, useState } from "react";
import { apagarFoto, getFoto, reduzirFoto, salvarFoto } from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";

const iniciais = (nome: string) => nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";

/** Foto do funcionário: reduzida a 256 px no navegador antes de enviar. */
export function FotoFuncionario({ code, nome, onErro }: { code: number; nome: string; onErro: (msg: string) => void }): JSX.Element {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // O endereço vive num ref: o cleanup do desmontar não roda o updater do setState.
  const atual = useRef<string | null>(null);
  const mostrar = (b: Blob | null) => {
    if (atual.current) URL.revokeObjectURL(atual.current);
    atual.current = b ? URL.createObjectURL(b) : null;
    setUrl(atual.current);
  };
  useEffect(() => {
    let vivo = true;
    getFoto(code).then((b) => { if (vivo) mostrar(b); }).catch(() => { if (vivo) mostrar(null); });
    return () => { vivo = false; };
  }, [code]);
  useEffect(() => () => { if (atual.current) URL.revokeObjectURL(atual.current); }, []);

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try { const b = await reduzirFoto(f); await salvarFoto(code, b); mostrar(b); }
    catch (e) { onErro(errMessage(e, "Não foi possível gravar a foto.")); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  const apagar = async () => {
    setBusy(true);
    try { await apagarFoto(code); mostrar(null); } catch (e) { onErro(errMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div className="func-foto-box">
      <div className="func-foto" aria-label={`Foto de ${nome}`} role="img">
        {url ? <img src={url} alt="" /> : <span>{iniciais(nome)}</span>}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Escolher foto" onChange={(e) => void escolher(e.target.files?.[0])} />
      <div style={{ display: "flex", gap: 4 }}>
        <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => input.current?.click()}>{url ? "Trocar foto" : "Incluir foto"}</button>
        {url && <button className="erp-btn erp-btn-sm erp-btn-danger" disabled={busy} onClick={() => void apagar()} aria-label="Apagar foto">×</button>}
      </div>
    </div>
  );
}

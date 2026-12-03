import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { DxfViewer } from "dxf-viewer";

// Desenho 2D (DXF) no posto: zoom e arraste. Os textos da cota só aparecem se
// houver fonte carregada; sem internet, o visualizador mostra a geometria.
export default function VisualizadorDxf({ url }: { url: string }): JSX.Element {
  const caixa = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState("Carregando o desenho…");

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    let vivo = true;
    const viewer = new DxfViewer(el, { clearColor: new THREE.Color(0xffffff), autoResize: true, colorCorrection: true });
    viewer.Load({ url, fonts: null })
      .then(() => { if (vivo) setEstado(""); })
      .catch((e: unknown) => { if (vivo) setEstado(`Não foi possível abrir o DXF: ${e instanceof Error ? e.message : "erro"}. Baixe e abra no CAD.`); });
    return () => { vivo = false; viewer.Destroy(); el.replaceChildren(); };
  }, [url]);

  return (
    <div className="erp-visualizador-3d">
      <div className="erp-visualizador-barra"><span style={{ opacity: 0.7 }}>Roda do mouse aproxima · arraste para mover</span></div>
      <div className="erp-visualizador-palco">
        {/* O canvas do dxf-viewer vive num nó sem filhos do React: "{estado && …}" com
            texto vazio virava textContent = "" e apagava o canvas. */}
        <div ref={caixa} className="erp-visualizador-tela" />
        {estado ? <div className="erp-visualizador-aviso">{estado}</div> : null}
      </div>
    </div>
  );
}

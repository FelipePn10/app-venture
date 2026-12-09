import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import occtWasm from "occt-import-js/dist/occt-import-js.wasm?url";

// Modelo 3D no posto: girar, aproximar e ver a peça sem programa de CAD.
// STL/OBJ/GLB abrem com os carregadores do three; STEP/IGES passam pelo
// OpenCascade (WebAssembly), que triangula a peça no próprio computador.

const MATERIAL = new THREE.MeshStandardMaterial({ color: 0x9aa7b4, metalness: 0.35, roughness: 0.55, side: THREE.DoubleSide });

/** Libera geometria, materiais e texturas do modelo (o material padrão é compartilhado e fica). */
function liberar(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m === MATERIAL) continue;
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}

async function montar(conteudo: Blob, extensao: string): Promise<THREE.Object3D> {
  const buf = await conteudo.arrayBuffer();
  switch (extensao) {
    case "stl": {
      const geo = new STLLoader().parse(buf);
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, MATERIAL);
    }
    case "obj": {
      const obj = new OBJLoader().parse(new TextDecoder().decode(buf));
      obj.traverse((o) => { if (o instanceof THREE.Mesh) o.material = MATERIAL; });
      return obj;
    }
    case "glb": {
      const gltf = await new GLTFLoader().parseAsync(buf, "");
      return gltf.scene;
    }
    case "step": case "stp": case "iges": case "igs": {
      const { default: occtimportjs } = await import("occt-import-js");
      const occt = await occtimportjs({ locateFile: () => occtWasm });
      const bytes = new Uint8Array(buf);
      const r = extensao.startsWith("st") ? occt.ReadStepFile(bytes, null) : occt.ReadIgesFile(bytes, null);
      if (!r.success || r.meshes.length === 0) throw new Error("o arquivo não tem geometria legível");
      const grupo = new THREE.Group();
      for (const m of r.meshes) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
        if (m.attributes.normal) geo.setAttribute("normal", new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
        else geo.computeVertexNormals();
        geo.setIndex(m.index.array);
        // Preto puro é "sem cor" na prática (o IGES sem cor chega assim do
        // OpenCascade) e some sob a luz: usa o cinza metálico padrão.
        const temCor = !!m.color && m.color.some((v) => v > 0.02);
        const mat = temCor ? new THREE.MeshStandardMaterial({ color: new THREE.Color(...m.color!), metalness: 0.3, roughness: 0.6, side: THREE.DoubleSide }) : MATERIAL;
        grupo.add(new THREE.Mesh(geo, mat));
      }
      return grupo;
    }
  }
  throw new Error("formato 3D não suportado");
}

export default function Visualizador3D({ conteudo, extensao }: { conteudo: Blob; extensao: string }): JSX.Element {
  const caixa = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<"carregando" | "pronto" | string>("carregando");
  const [arame, setArame] = useState(false);
  const cena = useRef<{ modelo?: THREE.Object3D; reenquadrar?: () => void }>({});

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    let vivo = true;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf3f5f7);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
    const luz = new THREE.DirectionalLight(0xffffff, 1.4);
    luz.position.set(1, 2, 3);
    scene.add(luz);
    const camera = new THREE.PerspectiveCamera(45, el.clientWidth / Math.max(el.clientHeight, 1), 0.01, 1e7);
    const controles = new OrbitControls(camera, renderer.domElement);
    controles.enableDamping = true;
    let quadro = 0;
    const animar = () => { quadro = requestAnimationFrame(animar); controles.update(); renderer.render(scene, camera); };
    animar();
    const observador = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      camera.aspect = el.clientWidth / Math.max(el.clientHeight, 1);
      camera.updateProjectionMatrix();
    });
    observador.observe(el);

    montar(conteudo, extensao).then((modelo) => {
      // Montado depois de fechar (STEP grande demora): libera e não usa.
      if (!vivo) { liberar(modelo); return; }
      scene.add(modelo);
      cena.current.modelo = modelo;
      const reenquadrar = () => {
        const limites = new THREE.Box3().setFromObject(modelo);
        const centro = limites.getCenter(new THREE.Vector3());
        const raio = limites.getSize(new THREE.Vector3()).length() / 2 || 1;
        camera.near = raio / 1000;
        camera.far = raio * 100;
        camera.position.copy(centro).add(new THREE.Vector3(raio * 1.4, raio * 1.1, raio * 1.8));
        camera.updateProjectionMatrix();
        controles.target.copy(centro);
        controles.update();
      };
      cena.current.reenquadrar = reenquadrar;
      reenquadrar();
      setEstado("pronto");
    }).catch((e: unknown) => { if (vivo) setEstado(`Não foi possível abrir o modelo: ${e instanceof Error ? e.message : "erro"}. Baixe e abra no CAD.`); });

    return () => {
      vivo = false;
      cancelAnimationFrame(quadro);
      observador.disconnect();
      controles.dispose();
      liberar(scene);
      cena.current = {};
      renderer.dispose();
      // Sem isto o contexto WebGL fica preso até o coletor; abrir vários
      // modelos esgota o limite do navegador (tela preta).
      renderer.forceContextLoss();
      el.removeChild(renderer.domElement);
    };
  }, [conteudo, extensao]);

  useEffect(() => {
    cena.current.modelo?.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) (m as THREE.MeshStandardMaterial).wireframe = arame;
      }
    });
  }, [arame, estado]);

  return (
    <div className="erp-visualizador-3d">
      <div className="erp-visualizador-barra">
        <button type="button" className="erp-btn erp-btn-sm" disabled={estado !== "pronto"} onClick={() => cena.current.reenquadrar?.()}>Enquadrar</button>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" checked={arame} onChange={(e) => setArame(e.target.checked)} disabled={estado !== "pronto"} /> Arame
        </label>
        <span style={{ opacity: 0.7 }}>Arraste para girar · roda do mouse aproxima · botão direito move</span>
      </div>
      <div className="erp-visualizador-palco">
        <div ref={caixa} className="erp-visualizador-tela" />
        {estado !== "pronto" && <div className="erp-visualizador-aviso">{estado === "carregando" ? "Montando o modelo… (STEP grande pode levar alguns segundos)" : estado}</div>}
      </div>
    </div>
  );
}

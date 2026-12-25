import { auth, db } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://gstatic.com";
import {
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc
} from "https://gstatic.com";


const catalogoCol = collection(db, "catalogo_codigos");
const ocorrenciasCol = collection(db, "ocorrencias_gps");

let nomeUsuario = "Operador", catalogoCache = [], ocorrenciasCache = [];
let unsubCat = null, unsubOcor = null, watchId = null, timerId = null;
let inicioTs = null, ultimoPonto = null, posAtual = null, distTotal = 0, pausado = false;

const formatarNome = (u) => u.displayName || u.email.split("@")[0].replace(/[._-]/g, " ").replace(/\b\w/g, l => l.toUpperCase());
const $ = (id) => document.getElementById(id);
window.fazerLogin = async () => {
  const email = $("inputEmail").value.trim();
  const senha = $("inputSenha").value;
  const erro = $("erroLogin");
  const btn = $("btnEntrar");

  if (!email || !senha) {
    erro.innerText = "Preencha e-mail e senha.";
    erro.style.display = "block";
    return;
  }

  btn.disabled = true;
  btn.innerText = "Verificando...";
  erro.style.display = "none";

  try {
    await signInWithEmailAndPassword(auth, email, senha);
  } catch (e) {
    console.error("Erro no login:", e.code, e.message);
    erro.innerText = "E-mail ou senha inválidos.";
    erro.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.innerText = "Entrar no Sistema";
  }
};

$("btnEntrar")?.addEventListener("click", window.fazerLogin);
$("inputSenha")?.addEventListener("keyup", (event) => {
  if (event.key === "Enter") {
    window.fazerLogin();
  }
});

window.fazerLogout = async () => {
  if (watchId) navigator.geolocation.clearWatch(watchId);
  if (timerId) clearInterval(timerId);
  await signOut(auth);
};

onAuthStateChanged(auth, (user) => {
  $("telaLogin").style.display = user ? "none" : "block";
  $("appPrincipal").style.display = user ? "block" : "none";
  if (user) {
    nomeUsuario = formatarNome(user);
    $("usuarioLogadoNome").innerText = nomeUsuario;
    iniciarEscutaBanco();
  } else {
    unsubCat?.();
    unsubOcor?.();
  }
});

window.trocarAba = (aba) => {
  $("secaoCampo").style.display = aba === "campo" ? "block" : "none";
  $("secaoCatalogo").style.display = aba === "catalogo" ? "block" : "none";
  $("tabCampo").classList.toggle("ativa", aba === "campo");
  $("tabCatalogo").classList.toggle("ativa", aba === "catalogo");
};

window.adicionarAoCatalogo = async () => {
  const codigo = $("novoCodigo").value.trim().toUpperCase();
  const descricao = $("novaDescricao").value.trim();
  if (!codigo || !descricao) return alert("Preencha o código e a descrição.");
  try {
    await addDoc(catalogoCol, { codigo, descricao, criadoEm: serverTimestamp() });
    $("novoCodigo").value = "";
    $("novaDescricao").value = "";
    alert(`Código "${codigo}" salvo!`);
  } catch (e) {
    alert("Erro ao salvar: " + e.message);
  }
};
window.importarEmMassa = async () => {
  const linhas = $("textoImportacaoMassa").value.trim().split("\n");
  const batch = writeBatch(db);
  let total = 0;

  for (const linha of linhas) {
    const [cod, ...desc] = linha.split(";");
    const codigo = cod?.trim().toUpperCase();
    const descricao = desc.join(";").trim();
    if (codigo && descricao) {
      batch.set(doc(catalogoCol), { codigo, descricao, criadoEm: serverTimestamp() });
      total++;
    }
  }

  if (!total) return alert("Nenhuma linha válida. Use: CODIGO; Descrição");
  const btn = $("btnImportarMassa");
  btn.disabled = true;
  btn.innerText = `Importando ${total}...`;

  try {
    await batch.commit();
    $("textoImportacaoMassa").value = "";
    alert(`${total} códigos importados!`);
  } catch (e) {
    alert("Erro na importação: " + e.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "Importar Todos os Códigos";
  }
};

window.excluirDoCatalogo = async (id, codigo) => {
  if (confirm(`Remover "${codigo}" do catálogo?`)) {
    await deleteDoc(doc(db, "catalogo_codigos", id));
  }
};

window.mostrarPreviaDescricao = () => {
  const item = catalogoCache.find(c => c.id === $("selectCodigo").value);
  const previa = $("previaDescricao");
  previa.style.display = item ? "block" : "none";
  if (item) previa.innerHTML = `<strong>Ação (${item.codigo}):</strong> ${item.descricao}`;
};

const obterKmAtual = () => (parseFloat($("kmInicial")?.value) || 0) + ((distTotal / 1000) * (Number($("sentidoVia")?.value) || 1));
const formatarKm = (km) => `KM ${km.toFixed(3).replace(".", ",")}`;

window.ativarSomRadar = ativarSomRadar;
window.fecharAlertaRadar = fecharAlertaRadar;
window.atualizarRadarManual = () => posAtual && verificarProximidadePontos(posAtual, ocorrenciasCache, true);

window.iniciarOuRetomar = () => {
  if (!("geolocation" in navigator)) return alert("GPS não suportado.");
  if (!pausado) {
    distTotal = 0;
    inicioTs = Date.now();
    limparTrilhaMapa();
    if ($("kmAtualDisplay")) $("kmAtualDisplay").innerText = formatarKm(obterKmAtual());
    timerId = setInterval(() => $("tempoDisplay").innerText = formatarTempo(Math.floor((Date.now() - inicioTs) / 1000)), 1000);
  }
  ultimoPonto = null;
  pausado = false;
  $("status").innerText = "Rastreando...";
  $("btnIniciar").disabled = true;
  $("btnIniciar").innerText = "Iniciar";
  $("btnPausar").disabled = false;
  $("btnFinalizar").disabled = false;
  if ($("kmInicial")) $("kmInicial").disabled = true;
  if ($("sentidoVia")) $("sentidoVia").disabled = true;

  watchId = navigator.geolocation.watchPosition(
    ({ coords: { latitude: lat, longitude: lon, accuracy } }) => {
      if (accuracy > 35 && ultimoPonto) return;
      posAtual = { lat, lon };
      $("coordAtual").innerText = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
      verificarProximidadePontos(posAtual, ocorrenciasCache);
      const trecho = ultimoPonto ? calcularDistancia(ultimoPonto.lat, ultimoPonto.lon, lat, lon) : 0;
      const moveu = !ultimoPonto || (trecho >= 1.5 && trecho <= 30);
      if (moveu) {
        distTotal += trecho;
        ultimoPonto = posAtual;
        $("distanciaDisplay").innerText = formatarDistancia(distTotal);
        if ($("kmAtualDisplay")) $("kmAtualDisplay").innerText = formatarKm(obterKmAtual());
      }
      atualizarTrilhaNoMapa(lat, lon, moveu, nomeUsuario, ocorrenciasCache);
    },
    (err) => $("status").innerText = "Erro GPS: " + err.message,
    { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
  );
};

window.pausarPercurso = () => {
  if (watchId) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  pausado = true;
  ultimoPonto = null;
  $("status").innerText = "Pausado (tempo correndo)";
  $("btnIniciar").disabled = false;
  $("btnIniciar").innerText = "Retomar";
  $("btnPausar").disabled = true;
};

window.finalizarPercurso = () => {
  if (watchId) navigator.geolocation.clearWatch(watchId);
  if (timerId) clearInterval(timerId);
  watchId = timerId = ultimoPonto = null;
  pausado = false;
  $("status").innerText = "Finalizado";
  $("btnIniciar").disabled = false;
  $("btnIniciar").innerText = "Iniciar";
  $("btnPausar").disabled = true;
  $("btnFinalizar").disabled = true;
  if ($("kmInicial")) $("kmInicial").disabled = false;
  if ($("sentidoVia")) $("sentidoVia").disabled = false;
};

function iniciarEscutaBanco() {
  unsubCat = onSnapshot(query(catalogoCol, orderBy("codigo", "asc")), (snap) => {
    catalogoCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    $("totalCatalogo").innerText = catalogoCache.length;
    $("listaCatalogo").innerHTML = catalogoCache.length
      ? catalogoCache.map(i => `<div class="catalogo-item"><div><strong>${i.codigo}</strong><div class="catalogo-desc">${i.descricao}</div></div><button type="button" class="btn-excluir" onclick="excluirDoCatalogo('${i.id}','${i.codigo}')">Excluir</button></div>`).join("")
      : "Nenhum código cadastrado.";
    const sel = $("selectCodigo"), val = sel.value;
    sel.innerHTML = `<option value="">-- Escolha um código (${catalogoCache.length}) --</option>` +
      catalogoCache.map(i => `<option value="${i.id}">${i.codigo} - ${i.descricao.slice(0, 40)}...</option>`).join("");
    sel.value = val;
    mostrarPreviaDescricao();
  });

  unsubOcor = onSnapshot(query(ocorrenciasCol, orderBy("criadoEm", "desc")), (snap) => {
    ocorrenciasCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderizarListaSinais();
    atualizarPinosNoMapa(ocorrenciasCache);
    if (posAtual) verificarProximidadePontos(posAtual, ocorrenciasCache, true);
  });
}

window.salvarSinalNoBanco = async () => {
  const itemCat = catalogoCache.find(c => c.id === $("selectCodigo").value);
  if (!itemCat) return alert("Selecione um código antes de gravar.");
  if (!posAtual) return alert("Inicie o percurso para obter o GPS.");
  const kmRegistro = formatarKm(obterKmAtual());
  try {
    await addDoc(ocorrenciasCol, {
      codigo: itemCat.codigo,
      descricaoAcao: itemCat.descricao,
      observacaoLocal: $("obsLocal").value.trim(),
      kmVia: kmRegistro,
      lat: posAtual.lat,
      lon: posAtual.lon,
      distanciaNoMomento: formatarDistancia(distTotal),
      status: "PENDENTE",
      registradoPor: nomeUsuario,
      dataRegistro: new Date().toLocaleString("pt-BR"),
      criadoEm: serverTimestamp(),
      corrigidoEm: null,
      corrigidoPor: null
    });
    $("obsLocal").value = "";
    alert(`Ocorrência "${itemCat.codigo}" registrada no ${kmRegistro}!`);
  } catch (e) {
    alert("Erro ao salvar: " + e.message);
  }
};
window.marcarComoCorrigido = async (id, codigo) => {
  if (confirm(`Confirmar conclusão para "${codigo}"?`)) {
    await updateDoc(doc(db, "ocorrencias_gps", id), {
      status: "CORRIGIDO",
      corrigidoEm: new Date().toLocaleString("pt-BR"),
      corrigidoPor: nomeUsuario
    });
  }}
window.renderizarListaSinais = () => {
  const filtro = $("filtroStatus").value;
  const busca = $("buscaCodigo").value.trim().toUpperCase();
  const filtrados = ocorrenciasCache.filter(i =>
    (filtro === "TODOS" || i.status === filtro) &&
    (!busca || i.codigo.includes(busca) || i.descricaoAcao.toUpperCase().includes(busca) || (i.kmVia && i.kmVia.toUpperCase().includes(busca)))
  );

  $("listaSinais").innerHTML = filtrados.length ? filtrados.map(i => {
    const ok = i.status === "CORRIGIDO";
    const urlMaps = "https://google.com" + i.lat + "," + i.lon;
    return `<div class="card-sinal ${ok ? "corrigido" : "pendente"}">
      <div class="card-header">
        <strong>${i.codigo} ${i.kmVia ? `(${i.kmVia})` : ""}</strong>
        <span class="badge">${i.status}</span>
      </div>
      <div><strong>Atuação:</strong> ${i.descricaoAcao}</div>
      <div><strong>Coordenadas:</strong> ${i.lat.toFixed(6)}, ${i.lon.toFixed(6)} (${i.distanciaNoMomento})</div>
      ${i.observacaoLocal ? `<div><strong>Referência:</strong> ${i.observacaoLocal}</div>` : ""}
      <div><small>Por: ${i.registradoPor || "-"} em ${i.dataRegistro || "-"}</small></div>
      ${ok ? `<div style="color:#198754;margin-top:4px;"><strong>Corrigido por:</strong> ${i.corrigidoPor || "Equipe"} em ${i.corrigidoEm}</div>` : ""}
      <div class="card-acoes">
        <a href="${urlMaps}" target="_blank" class="btn-rota">Abrir Rota no GPS</a>
        ${!ok ? `<button type="button" class="btn-corrigir" onclick="marcarComoCorrigido('${i.id}','${i.codigo}')">Marcar Defeito Corrigido</button>` : ""}
      </div>
    </div>`;
  }).join("") : "Nenhuma ocorrência encontrada.";
};

window.exportarCSV = () => {
  if (!ocorrenciasCache.length) return alert("Não há ocorrências para exportar.");
  const cab = ["Codigo", "KM Via", "Atuacao", "Referencia", "Status", "Lat", "Lon", "Distancia", "Data Reg", "Registrado Por", "Data Corr", "Corrigido Por", "Maps"];
  const linhas = ocorrenciasCache.map(i => [
    i.codigo, i.kmVia || "", i.descricaoAcao, i.observacaoLocal || "", i.status, i.lat.toFixed(6), i.lon.toFixed(6),
    i.distanciaNoMomento, i.dataRegistro || "", i.registradoPor || "", i.corrigidoEm || "", i.corrigidoPor || "",
    "https://google.com" + i.lat + "," + i.lon
  ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(";"));

  const blob = new Blob(["\uFEFF" + [cab.join(";"), ...linhas].join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(blob),
    download: `relatorio_ocorrencias_${new Date().toISOString().slice(0, 10)}.csv`
  });
  a.click();
  URL.revokeObjectURL(a.href);
};

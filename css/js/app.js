import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://gstatic.com";
import { db, auth } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://gstatic.com";

import { 
  collection, addDoc, deleteDoc, onSnapshot,
  doc, updateDoc, query, orderBy, serverTimestamp, writeBatch
} from "https://gstatic.com";
import {
  calcularDistancia, formatarDistancia, formatarTempo,
  limparTrilhaMapa, atualizarTrilhaNoMapa, atualizarPinosNoMapa,
  ativarSomRadar, fecharAlertaRadar, verificarProximidadePontos
} from "./gps-mapa.js";

const catalogoCol = collection(db, "catalogo_codigos");
const ocorrenciasCol = collection(db, "ocorrencias_gps");

let nomeUsuarioAtual = "Operador";
let catalogoCache = [];
let ocorrenciasCache = [];
let unsubCatalogo = null;
let unsubOcorrencias = null;

// Estado do percurso
let watchId = null;
let timerInterval = null;
let inicioTimestamp = null;
let segundosDecorridos = 0;
let ultimoPonto = null;
let posicaoAtual = null;
let distanciaTotalMetros = 0;
let pausado = false;

// Expõe funções de áudio/alerta do módulo gps-mapa para o HTML
window.ativarSomRadar = ativarSomRadar;
window.fecharAlertaRadar = fecharAlertaRadar;
window.atualizarRadarManual = function() {
  if (posicaoAtual) verificarProximidadePontos(posicaoAtual, ocorrenciasCache, true);
};
// =========================================================================
// 1. AUTENTICAÇÃO E NOME DO OPERADOR LOGADO
// =========================================================================
function obterNomeFormatado(user) {
  if (user.displayName) return user.displayName;
  const prefixo = user.email.split("@")[0];
  return prefixo
    .replace(/[._-]/g, " ")
    .replace(/\b\w/g, letra => letra.toUpperCase());
}

window.fazerLogin = async function() {
  const email = document.getElementById("inputEmail").value.trim();
  const senha = document.getElementById("inputSenha").value;
  const erroBox = document.getElementById("erroLogin");
  const btn = document.getElementById("btnEntrar");

  if (!email || !senha) {
    erroBox.innerText = "Preencha o e-mail e a senha.";
    erroBox.style.display = "block";
    return;
  }

  btn.disabled = true;
  btn.innerText = "Verificando...";
  erroBox.style.display = "none";
 try {
    await signInWithEmailAndPassword(auth, email, senha);
  } catch (e) {
    erroBox.innerText = "E-mail ou senha inválidos.";
    erroBox.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.innerText = "Entrar no Sistema";
  }
};
window.fazerLogout = async function() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  if (timerInterval !== null) clearInterval(timerInterval);
  await signOut(auth);
};

onAuthStateChanged(auth, (user) => {
  if (user) {
    nomeUsuarioAtual = obterNomeFormatado(user);
    document.getElementById("telaLogin").style.display = "none";
    document.getElementById("appPrincipal").style.display = "block";
    document.getElementById("usuarioLogadoNome").innerText = nomeUsuarioAtual;
    iniciarEscutaBancoDados();
  } else {
    document.getElementById("appPrincipal").style.display = "none";
    document.getElementById("telaLogin").style.display = "block";
    if (unsubCatalogo) unsubCatalogo();
    if (unsubOcorrencias) unsubOcorrencias();
  }
});
// =========================================================================
// 2. NAVEGAÇÃO E CATÁLOGO DE CÓDIGOS
// =========================================================================
window.trocarAba = function(aba) {
  document.getElementById("secaoCampo").style.display = aba === "campo" ? "block" : "none";
  document.getElementById("secaoCatalogo").style.display = aba === "catalogo" ? "block" : "none";
  document.getElementById("tabCampo").classList.toggle("ativa", aba === "campo");
  document.getElementById("tabCatalogo").classList.toggle("ativa", aba === "catalogo");
};

window.adicionarAoCatalogo = async function() {
  const codigo = document.getElementById("novoCodigo").value.trim().toUpperCase();
  const descricao = document.getElementById("novaDescricao").value.trim();

  if (!codigo || !descricao) {
    return alert("Preencha o código e a descrição de atuação.");
  }

  try {
    await addDoc(catalogoCol, { codigo, descricao, criadoEm: serverTimestamp() });
    document.getElementById("novoCodigo").value = "";
    document.getElementById("novaDescricao").value = "";
    alert(`Código "${codigo}" salvo!`);
  } catch (e) {
    alert("Erro ao salvar: " + e.message);
  }
};
window.importarEmMassa = async function() {
  const texto = document.getElementById("textoImportacaoMassa").value.trim();
  if (!texto) return alert("Cole a lista de códigos e descrições primeiro.");

  const linhas = texto.split("\n");
  const batch = writeBatch(db);
  let contador = 0;

  for (const linha of linhas) {
    if (!linha.trim()) continue;
    const partes = linha.split(";");
    if (partes.length < 2) continue;

    const codigo = partes[0].trim().toUpperCase();
    const descricao = partes.slice(1).join(";").trim();

    if (codigo && descricao) {
      const novoDocRef = doc(catalogoCol);
      batch.set(novoDocRef, { codigo, descricao, criadoEm: serverTimestamp() });
      contador++;
    }
  }

  if (contador === 0) {
    return alert("Nenhuma linha válida encontrada. Use o formato: CODIGO; Descrição da atuação");
  }
 const btn = document.getElementById("btnImportarMassa");
  btn.disabled = true;
  btn.innerText = `Importando ${contador} códigos...`;

  try {
    await batch.commit();
    document.getElementById("textoImportacaoMassa").value = "";
    alert(`${contador} códigos importados com sucesso!`);
  } catch (e) {
    alert("Erro na importação: " + e.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "Importar Todos os Códigos";
  }
};

window.excluirDoCatalogo = async function(id, codigo) {
  if (!confirm(`Remover o código "${codigo}" do catálogo?`)) return;
  await deleteDoc(doc(db, "catalogo_codigos", id));
};

window.mostrarPreviaDescricao = function() {
  const idSelecionado = document.getElementById("selectCodigo").value;
  const previa = document.getElementById("previaDescricao");
  const item = catalogoCache.find(c => c.id === idSelecionado);

  if (item) {
    previa.style.display = "block";
    previa.innerHTML = `<strong>Ação para a equipe (${item.codigo}):</strong> ${item.descricao}`;
  } else {
    previa.style.display = "none";
  }
};
// =========================================================================
// 3. CONTROLE DE PERCURSO GPS
// =========================================================================
window.iniciarOuRetomar = function() {
  if (!("geolocation" in navigator)) return alert("GPS não suportado.");

  if (!pausado) {
    distanciaTotalMetros = 0;
    segundosDecorridos = 0;
    inicioTimestamp = Date.now();
    limparTrilhaMapa();

    timerInterval = setInterval(() => {
      segundosDecorridos = Math.floor((Date.now() - inicioTimestamp) / 1000);
      document.getElementById("tempoDisplay").innerText = formatarTempo(segundosDecorridos);
    }, 1000);
  }
  ultimoPonto = null;
  pausado = false;
 document.getElementById("status").innerText = "Rastreando...";
  document.getElementById("btnIniciar").disabled = true;
  document.getElementById("btnIniciar").innerText = "Iniciar";
  document.getElementById("btnPausar").disabled = false;
  document.getElementById("btnFinalizar").disabled = false;

  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      if (accuracy > 35 && ultimoPonto !== null) return;

      posicaoAtual = { lat: latitude, lon: longitude };
      document.getElementById("coordAtual").innerText = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

      verificarProximidadePontos(posicaoAtual, ocorrenciasCache);

      if (ultimoPonto === null) {
        ultimoPonto = posicaoAtual;
        atualizarTrilhaNoMapa(latitude, longitude, true, nomeUsuarioAtual, ocorrenciasCache);
      }
       else {
        const trecho = calcularDistancia(ultimoPonto.lat, ultimoPonto.lon, latitude, longitude);
        if (trecho > 2) {
          distanciaTotalMetros += trecho;
          ultimoPonto = posicaoAtual;
          document.getElementById("distanciaDisplay").innerText = formatarDistancia(distanciaTotalMetros);
          atualizarTrilhaNoMapa(latitude, longitude, true, nomeUsuarioAtual, ocorrenciasCache);
        } else {
          atualizarTrilhaNoMapa(latitude, longitude, false, nomeUsuarioAtual, ocorrenciasCache);
        }
      }
    },
    (err) => { document.getElementById("status").innerText = "Erro GPS: " + err.message; },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
  );
};
window.pausarPercurso = function() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  pausado = true;
  ultimoPonto = null;

  document.getElementById("status").innerText = "Pausado (tempo correndo)";
  document.getElementById("btnIniciar").disabled = false;
  document.getElementById("btnIniciar").innerText = "Retomar";
  document.getElementById("btnPausar").disabled = true;
};

window.finalizarPercurso = function() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  if (timerInterval !== null) clearInterval(timerInterval);
  watchId = null;
  timerInterval = null;
  pausado = false;
  ultimoPonto = null;

  document.getElementById("status").innerText = "Finalizado";
  document.getElementById("btnIniciar").disabled = false;
  document.getElementById("btnIniciar").innerText = "Iniciar";
  document.getElementById("btnPausar").disabled = true;
  document.getElementById("btnFinalizar").disabled = true;
};
// =========================================================================
// 4. OCORRÊNCIAS EM TEMPO REAL E EXPORTAÇÃO CSV
// ========================================================================


function iniciarEscutaBancoDados() {
unsubCatalogo = onSnapshot(query(catalogoCol, orderBy("codigo", "asc")), (snapshot) => {
catalogoCache = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
document.getElementById("totalCatalogo").innerText = catalogoCache.length;
const listaCat = document.getElementById("listaCatalogo");
listaCat.innerHTML = catalogoCache.length === 0
? "Nenhum código cadastrado."
: catalogoCache.map(item => <div class="catalogo-item"> <div> <strong>${item.codigo}</strong> <div class="catalogo-desc">${item.descricao}</div> </div> <button class="btn-excluir" onclick="excluirDoCatalogo('${item.id}', '${item.codigo}')">Excluir</button> </div>).join("");
const select = document.getElementById("selectCodigo");
const valorAtual = select.value;
select.innerHTML = <option value="">-- Escolha um código (${catalogoCache.length} disponíveis) --</option> +
catalogoCache.map(item => <option value="${item.id}">${item.codigo} - ${item.descricao.substring(0, 40)}...</option>).join("");
select.value = valorAtual;
mostrarPreviaDescricao();
});
unsubOcorrencias = onSnapshot(query(ocorrenciasCol, orderBy("criadoEm", "desc")), (snapshot) => {
ocorrenciasCache = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
renderizarListaSinais();
atualizarPinosNoMapa(ocorrenciasCache);
if (posicaoAtual) verificarProximidadePontos(posicaoAtual, ocorrenciasCache, true);
});
}
window.salvarSinalNoBanco = async function() {
const idCatalogo = document.getElementById("selectCodigo").value;
const obsLocal = document.getElementById("obsLocal").value.trim();
if (!idCatalogo) return alert("Selecione um código cadastrado antes de gravar.");
if (!posicaoAtual) return alert("Inicie o percurso para obter sua posição GPS atual.");
const itemCat = catalogoCache.find(c => c.id === idCatalogo);
try {
await addDoc(ocorrenciasCol, {
codigo: itemCat.codigo,
descricaoAcao: itemCat.descricao,
observacaoLocal: obsLocal,
lat: posicaoAtual.lat,
lon: posicaoAtual.lon,
distanciaNoMomento: formatarDistancia(distanciaTotalMetros),
status: "PENDENTE",
registradoPor: nomeUsuarioAtual,
dataRegistro: new Date().toLocaleString("pt-BR"),
criadoEm: serverTimestamp(),
corrigidoEm: null,
corrigidoPor: null
});

 document.getElementById("obsLocal").value = "";
    alert('Ocorrência "' + itemCat.codigo + '" registrada por ' + nomeUsuarioAtual + '!');
  } catch (e) {
    alert("Erro ao salvar: " + e.message);
  }
};

window.marcarComoCorrigido = async function(idDocumento, codigo) {
  if (!confirm('Confirmar que ' + nomeUsuarioAtual + ' concluiu a atuação para "' + codigo + '"?')) return;

  await updateDoc(doc(db, "ocorrencias_gps", idDocumento), {
    status: "CORRIGIDO",
    corrigidoEm: new Date().toLocaleString("pt-BR"),
    corrigidoPor: nomeUsuarioAtual
  });
};

window.renderizarListaSinais = function() {
  const filtro = document.getElementById("filtroStatus").value;
  const busca = document.getElementById("buscaCodigo").value.trim().toUpperCase();
  const container = document.getElementById("listaSinais");

  const filtrados = ocorrenciasCache.filter(item => {
    const bateStatus = filtro === "TODOS" || item.status === filtro;
    const bateBusca = !busca || item.codigo.includes(busca) || item.descricaoAcao.toUpperCase().includes(busca);
    return bateStatus && bateBusca;
  });

  if (filtrados.length === 0) {
    container.innerHTML = "Nenhuma ocorrência encontrada.";
    return;
  }

  container.innerHTML = filtrados.map(item => {
    const isCorrigido = item.status === "CORRIGIDO";
    const linkGoogleMaps = 'https://google.com' + item.lat + ',' + item.lon;

    const htmlReferencia = item.observacaoLocal
      ? '<div><strong>Referência:</strong> ' + item.observacaoLocal + '</div>'
      : '';

    const htmlCorrigido = isCorrigido
      ? '<div style="color:#28a745; margin-top:4px;"><strong>Corrigido por:</strong> ' + (item.corrigidoPor || 'Equipe') + ' em ' + item.corrigidoEm + '</div>'
      : '';

    const htmlBotaoCorrigir = !isCorrigido
      ? '<button class="btn-corrigir" onclick="marcarComoCorrigido(\'' + item.id + '\', \'' + item.codigo + '\')">Marcar Defeito Corrigido</button>'
      : '';

    return '<div class="card-sinal ' + (isCorrigido ? 'corrigido' : 'pendente') + '">' +
      '<div class="card-header">' +
        '<strong>' + item.codigo + '</strong>' +
        '<span class="badge">' + item.status + '</span>' +
      '</div>' +
      '<div><strong>Atuação necessária:</strong> ' + item.descricaoAcao + '</div>' +
      '<div><strong>Coordenadas:</strong> ' + item.lat.toFixed(6) + ', ' + item.lon.toFixed(6) + ' (' + item.distanciaNoMomento + ')</div>' +
      htmlReferencia +
      '<div><small>Registrado por: ' + (item.registradoPor || '-') + ' em ' + (item.dataRegistro || '-') + '</small></div>' +
      htmlCorrigido +
      '<div class="card-acoes">' +
        '<a href="' + linkGoogleMaps + '" target="_blank" class="btn-rota">Abrir Rota no GPS</a>' +
        htmlBotaoCorrigir +
      '</div>' +
    '</div>';
  }).join("");
};

window.exportarCSV = function() {
  if (ocorrenciasCache.length === 0) {
    return alert("Não há ocorrências registradas para exportar.");
  }

  const cabecalho = [
    "Codigo", "Atuacao Necessaria", "Referencia Local", "Status",
    "Latitude", "Longitude", "Distancia Trajeto", "Data Registro",
    "Registrado Por", "Data Correcao", "Corrigido Por", "Link Google Maps"
  ];

  const linhas = ocorrenciasCache.map(item => {
    const linkMaps = 'https://google.com' + item.lat + ',' + item.lon;
    const campos = [
      item.codigo,
      item.descricaoAcao,
      item.observacaoLocal || "",
      item.status,
      item.lat.toFixed(6),
      item.lon.toFixed(6),
      item.distanciaNoMomento,
      item.dataRegistro || "",
      item.registradoPor || "",
      item.corrigidoEm || "",
      item.corrigidoPor || "",
      linkMaps
    ];
    return campos.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(";");
  });

  const conteudoCSV = "\uFEFF" + [cabecalho.join(";"), ...linhas].join("\n");
  const blob = new Blob([conteudoCSV], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const dataHoje = new Date().toISOString().slice(0, 10);
  link.download = 'relatorio_ocorrencias_gps_' + dataHoje + '.csv';
  link.click();
  URL.revokeObjectURL(url);
};

import { db, auth } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://gstatic.com";
import {
  collection, addDoc, deleteDoc, onSnapshot,
  doc, updateDoc, query, orderBy, serverTimestamp, writeBatch
} from "https://gstatic.com";










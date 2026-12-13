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

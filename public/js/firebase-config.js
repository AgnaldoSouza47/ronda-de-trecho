// Import the functions you need from the SDKs you need
import { initializeApp } from "https://gstatic.com";
import { getAuth } from "https://gstatic.com";
import { getFirestore } from "https://gstatic.com";

// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyClPd-Ce0N59KVxAUJH8CZBedYp_hPYsO4",
  authDomain: "ronda-de-trecho.firebaseapp.com",
  projectId: "ronda-de-trecho",
  storageBucket: "ronda-de-trecho.firebasestorage.app",
  messagingSenderId: "350084796107",
  appId: "1:350084796107:web:b0a1f37f969432c519554e",
  measurementId: "G-Q566PKMZ7M"
};
// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
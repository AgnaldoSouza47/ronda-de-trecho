import { initializeApp } from "https://gstatic.com";
import { getFirestore } from "https://gstatic.com";
import { getAuth } from "https://gstatic.com";

const firebaseConfig = {
  apiKey: "AIzaSyClPd-Ce0N59KVxAUJH8CZBedYp_hPYsO4",
  authDomain: "ronda-de-trecho.firebaseapp.com",
  projectId: "ronda-de-trecho",
  storageBucket: "ronda-de-trecho.firebasestorage.app",
  messagingSenderId:"350084796107",
  appId: "1:350084796107:web:08b2cc492067a03e19554e",
 measurementId: "G-ZMS5ZTJX7X"
};
// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

export const db = getFirestore(app);
export const auth = getAuth(app);

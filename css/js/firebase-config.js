import { initializeApp } from "https://gstatic.com";
import { getFirestore } from "https://gstatic.com";
import { getAuth } from "https://gstatic.com";

const firebaseConfig = {
  apiKey: "SUA_API_KEY",
  authDomain: "SEU_https://firebaseapp.com",
  projectId: "SEU_PROJETO_ID",
  storageBucket: "SEU_https://appspot.com",
  messagingSenderId: "SEU_SENDER_ID",
  appId: "SEU_APP_ID"
};
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyCcW6XiKV2PPKXEdjk3L7eASuCsjhb1J2A",
  authDomain: "kpgsurprise.firebaseapp.com",
  databaseURL: "https://kpgsurprise-default-rtdb.firebaseio.com",
  projectId: "kpgsurprise",
  storageBucket: "kpgsurprise.firebasestorage.app",
  messagingSenderId: "671373096388",
  appId: "1:671373096388:web:4264675fa869ac6c2ea091"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);

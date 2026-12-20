import { initializeApp } from 'firebase/app';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: "AIzaSyBpPB3jx8url2YRNPZK4ejXPT6Xc0Xt-vc",
  authDomain: "coffee-spark-ai-barista-caed4.firebaseapp.com",
  databaseURL: "https://coffee-spark-ai-barista-caed4-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "coffee-spark-ai-barista-caed4",
  storageBucket: "coffee-spark-ai-barista-caed4.firebasestorage.app",
  messagingSenderId: "684584555200",
  appId: "1:684584555200:web:aa181f3372c22d5ff05325",
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);

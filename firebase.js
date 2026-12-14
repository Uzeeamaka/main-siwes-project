import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyB-Et-jGQAg7-vMDIFXVwDxl56kRh-BDrg",
  authDomain: "departmental-dashboard-710ca.firebaseapp.com",
  projectId: "departmental-dashboard-710ca",
  storageBucket: "departmental-dashboard-710ca.firebasestorage.app",
  messagingSenderId: "1077234757224",
  appId: "1:1077234757224:web:3ef50862bf2e1f95cd55dd",
  measurementId: "G-1B8Q0J0E0W"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});

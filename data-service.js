import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc
} from "firebase/firestore";
import { auth, db } from "./firebase.js";

const transactionsCollection = collection(db, "transactions");
const transactionsQuery = query(transactionsCollection, orderBy("date", "desc"));
const budgetDocument = doc(db, "settings", "budget");

function reportWriteFailure(writePromise) {
  writePromise.catch((error) => {
    window.dispatchEvent(new CustomEvent("firestore-write-error", { detail: error }));
  });
}

export const departmentDataService = {
  watchTransactions(onChange, onError) {
    return onSnapshot(
      transactionsQuery,
      (snapshot) => {
        const transactions = snapshot.docs.map((transactionDocument) => ({
          id: transactionDocument.id,
          ...transactionDocument.data()
        }));
        onChange(transactions);
      },
      onError
    );
  },

  watchAllocatedBudget(onChange, onError) {
    return onSnapshot(
      budgetDocument,
      (snapshot) => {
        onChange(snapshot.exists() ? Number(snapshot.data().amount) : 1500000);
      },
      onError
    );
  },

  saveTransaction(transaction) {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error("You must be signed in to save transactions.");
    }

    const transactionDocument = doc(transactionsCollection);
    reportWriteFailure(setDoc(transactionDocument, {
      ...transaction,
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    }));
    return {
      ...transaction,
      id: transactionDocument.id
    };
  },

  deleteTransaction(transactionId) {
    reportWriteFailure(deleteDoc(doc(db, "transactions", transactionId)));
  },

  saveAllocatedBudget(amount) {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error("You must be signed in to update the budget.");
    }

    reportWriteFailure(setDoc(budgetDocument, {
      amount,
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    }));
  },

  isOnline() {
    return navigator.onLine;
  }
};

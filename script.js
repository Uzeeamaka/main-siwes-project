import {
    browserLocalPersistence,
    onAuthStateChanged,
    setPersistence,
    signInWithEmailAndPassword,
    signOut
} from "firebase/auth";
import { auth } from "./firebase.js";
import { departmentDataService } from "./data-service.js";

// Application State
let activeTransactionList = [];
let activeAllocatedBudget = 1500000;
let unsubscribeTransactions;
let unsubscribeBudget;
let offlineShellReady = false;

//DOM Element References
//kPI Metrics
const displayAllocatedBudget = document.getElementById("display-allocated-budget");
const displayTotalExpenses = document.getElementById("display-total-expenses");
const displayRemainingBalance = document.getElementById("display-remaining-balance");
const displayTotalInflows = document.getElementById("display-total-inflows");
const displayBurnRate = document.getElementById("display-burn-rate");

// Budget Health Elements
const progressBarFill = document.querySelector(".progress-bar-fill");
const progressBarTrack = document.querySelector(".progress-bar-track");
const categoryBreakdownList = document.querySelector(".category-breakdown-list");
const balanceStatusTag = document.querySelector(".balance-status-tag");

// Transaction Form Controls
const transactionEntryForm = document.getElementById("transaction-entry-form");
const transactionTitleInput = document.getElementById("transaction-title");
const transactionTypeInput = document.getElementById("transaction-type");
const transactionAmountInput = document.getElementById("transaction-amount");
const transactionCategoryInput = document.getElementById("transaction-category");
const transactionDateInput = document.getElementById("transaction-date");

// Table, Search and Filter Controls
const transactionTableBody = document.getElementById("transaction-table-body");
const tableSummaryTotal = document.getElementById("table-summary-total");
const tableSearchInput = document.getElementById("table-search-input");
const filterCategorySelect = document.getElementById("filter-category-select");
const filterTypeSelect = document.getElementById("filter-type-select");

// Action Buttons
const exportCsvButton = document.getElementById("export-csv-button");
const adjustBudgetButton = document.getElementById("adjust-budget-button");

// System status in footer
const footerStatusContainer = document.querySelector(".footer-status-badge");
const authPanel = document.getElementById("auth-panel");
const dashboardApp = document.getElementById("dashboard-app");
const signInForm = document.getElementById("sign-in-form");
const signInEmailInput = document.getElementById("sign-in-email");
const signInPasswordInput = document.getElementById("sign-in-password");
const signInError = document.getElementById("sign-in-error");
const signInButton = document.getElementById("sign-in-button");
const signOutButton = document.getElementById("sign-out-button");

// Utility Helper Functions
/* formatting Nigerian Naira Symbol */
const nairaCurrencyFormatter = new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
});

/**
 * Formats a plain number into standard Nigerian Naira currency: e.g. 45000 -> "₦45,000"
 * Uses the native browser Intl.NumberFormat API.
 * @param {number} numericAmount 
 * @returns {string} Formatted currency string
*/ 
function formatCurrency(numericAmount) {
    return nairaCurrencyFormatter.format(Number(numericAmount) || 0);
}

/**
 *  Formats a plain number into standard Nigerian Naira currency: e.g. 45000 -> "₦45,000"
 * Uses the native browser Intl.NumberFormat API.
 * @param {number} numericAmount 
 * @returns {string} Formatted currency string
*/
function getTodayDateString() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`; 
}

// Financial Calculation: computing totals, percentages and category distributions
/** 
 * calculates all summary metrics from given transaction list
 * @param {Array} transactions
 * @param {number} allocatedBudget
 * @returns {object} Calculated metric 
 */
function calculateFinancialMetrics(transactions, allocatedBudget) {
    let totalExpenses = 0;
    let totalInflows = 0;

    // category accumulator object
    const categoryTotals = {
        "Hardware & Equipment": 0,
        "Software & Cloud Licenses": 0,
        "Office & Lab Supplies": 0,
        "Facility & Network Maintenance": 0,
        "Logistics & Travel": 0,
        "Miscellaneous": 0
    };

    // Single-pass iteration through all transactions/reciepts, to calculate the grand total of money that has left the department
    transactions.forEach((transaction) => {
        const transactionAmount = Number(transaction.amount) || 0;

        if (transaction.type === "expense") {
            totalExpenses += transactionAmount;

            // Attributing amount to a specific departmental category
            if (Object.prototype.hasOwnProperty.call(categoryTotals, transaction.category)) {
                categoryTotals[transaction.category] += transactionAmount;
            } else {
                categoryTotals["Miscellaneous"] += transactionAmount;
            }
        } else if (transaction.type === "income") {
            totalInflows += transactionAmount;
        }
    });
           // Net Remaining Balance formula
    const remainingBalance = (allocatedBudget - totalExpenses) + totalInflows;
    // Budget Burn Rate
    const burnRatePercentage = allocatedBudget > 0
        ? Math.min(Math.round((totalExpenses / allocatedBudget) * 1000) / 10, 100)
        : 0;
    return {
        totalExpenses,
        totalInflows,
        remainingBalance,
        burnRatePercentage,
        categoryTotals
    };
}

// User Interface Rendering Functions
// Updates DOM Elements with freshly Calculated Data
/**
 * Recoputes metrics and updates all visual elements across the dashboard
 */
function renderDashboard() {
    const metrics = calculateFinancialMetrics(activeTransactionList, activeAllocatedBudget);

    // Update Metrics Cards
    if (displayAllocatedBudget) {
        displayAllocatedBudget.textContent = formatCurrency(activeAllocatedBudget);
    }
    if (displayTotalExpenses) {
        displayTotalExpenses.textContent = formatCurrency(metrics.totalExpenses);
    }
    if (displayTotalInflows) {
        displayTotalInflows.textContent = formatCurrency(metrics.totalInflows);
    }
    if (displayRemainingBalance) {
        displayRemainingBalance.textContent = formatCurrency(metrics.remainingBalance);
    }

    // Dynamic Health Indicator Badge: Card 3
    if (balanceStatusTag) {
        if (metrics.remainingBalance < 0) {
            balanceStatusTag.className = "balance-status-tag status-danger";
            balanceStatusTag.innerHTML = `<span class="status-indicator-dot"></span><span>Budget Deficit / Overdrawn</span>`;

            if (displayRemainingBalance) {
                displayRemainingBalance.className = "metric-value balance-amount-danger";
            }
        } else if (metrics.burnRatePercentage >= 85) {
            balanceStatusTag.className = "balance-status-tag status-warning";
            balanceStatusTag.innerHTML = `<span class="status-indicator-dot"></span><span>Threshold Warning (85%+ Spent)</span>`;

            if (displayRemainingBalance) {
                displayRemainingBalance.className = "metric-value balance-amount-warning";
            }
        } else {
            balanceStatusTag.className = "balance-status-tag status-safe";
            balanceStatusTag.innerHTML = `<span class="status-indicator-dot"></span><span>Healthy Budget</span>`;

            if (displayRemainingBalance) {
                displayRemainingBalance.className = "metric-value balance-amount-safe";
            }
        }
    }

    // Updates Progress Bar and Burn Rate
    if (displayBurnRate) {
        displayBurnRate.textContent = `${metrics.burnRatePercentage}%`;
    }
    if (progressBarFill) {
        const isBudgetDeficit = metrics.remainingBalance < 0;
        const isThresholdWarning = metrics.burnRatePercentage >= 85;
        const displayedFillPercentage = isBudgetDeficit
            ? 100
            : isThresholdWarning
                ? 85
                : metrics.burnRatePercentage;
        progressBarFill.style.width = `${displayedFillPercentage}%`;

        if (isBudgetDeficit) {
            progressBarFill.style.background = "var(--color-expenses-crimson)";
        } else if (isThresholdWarning) {
            progressBarFill.style.background = "var(--color-warning-amber)";
        } else {
            progressBarFill.style.background = "linear-gradient(90deg, var(--color-primary-green), var(--color-primary-tint-teal))";
        }
        if (progressBarTrack) {
            progressBarTrack.setAttribute("aria-valuenow", displayedFillPercentage);
            progressBarTrack.setAttribute(
                "aria-valuetext",
                `${metrics.burnRatePercentage}% of budget spent`
            );
        }
    }

    // Updating Category Breakdown List
    renderCategoryBreakdown(metrics.categoryTotals);
    //Updates Table with filtered records
    applyTableFiltersAndRender();
}

/**
 * Renders the breakdown list for categories
 * @param {Object} categoryTotals
 */
function renderCategoryBreakdown(categoryTotals) {
    if (!categoryBreakdownList) return;
    const categoryColorClassMap = {
         "Hardware & Equipment": "dot-equipment",
        "Software & Cloud Licenses": "dot-software",
        "Office & Lab Supplies": "dot-supplies",
        "Facility & Network Maintenance": "dot-maintenance",
        "Logistics & Travel": "dot-logistics",
        "Miscellaneous": "dot-equipment"
    };
    let generatedHtml = "";
    for (const[categoryName, totalSpent] of Object.entries(categoryTotals)) {
        const dotClass = categoryColorClassMap[categoryName] || "dot-equipment";
        generatedHtml += `
           <li class="category-item">
               <div class="category-name-group">
                   <span class="category-color-dot ${dotClass}"></span>
                   <span class="category-text">${categoryName}</span>
                   </div>
                   <span class="category-amount">${formatCurrency(totalSpent)}</span>
                    </li>
                `;
    }
    categoryBreakdownList.innerHTML = generatedHtml;
}

/**
 * Filters the active transaction list based on search keywords and dropdown filters
 */
function applyTableFiltersAndRender() {
    const searchKeyword = (tableSearchInput ? tableSearchInput.value : "").trim().toLowerCase();
    const selectCategory = filterCategorySelect? filterCategorySelect.value : "all";
    const selectFlowType = filterTypeSelect ? filterTypeSelect.value : "all";

    const filteredRecords = activeTransactionList.filter(record => {
        //Keyword match on description or category
        const matchesKeyword = 
        record.title.toLowerCase().includes(searchKeyword) ||
        record.category.toLowerCase().includes(searchKeyword);

        //Category filter match
        const matchesCategory =
            selectCategory === "all" || record.category === selectCategory;
            //Flow type filter match
            const matchesFlowType =
                selectFlowType === "all" || record.type === selectFlowType;

                return matchesKeyword && matchesCategory && matchesFlowType;
    });

    renderTransactionTable(filteredRecords);
}

/**
 * Renders the transaction rows into table body
 * @param {Array} recordsToRender
 */
function renderTransactionTable(recordsToRender) {
    if (!transactionTableBody) return;
    if (recordsToRender.length === 0) {
        transactionTableBody.innerHTML = `
        <tr>
        <td colspan="6" class="text-center" style="padding: 2.5rem 1rem; color: var(--color-text-muted);">
              <p style="font-weight: 500; margin-bottom: 0.25rem;">No transactions found matching your filter criteria.</p>
                 <small>Try clearing the search input or selecting "All Categories".</small>
                   </td>
                 </tr>  
               `;
               if (tableSummaryTotal) {
                  tableSummaryTotal.textContent =
                  formatCurrency(0);
               }
               return;
    }
    let calculatedNetVisibleOutFlow = 0;
    let tableHtmlRows = "";

    recordsToRender.forEach(record => {
        const isExpense = record.type === "expense";
        const badgeClass = isExpense ? "badge-expense" : "badge-income";
        const badgeText = isExpense ? "Expense" : "inflow";
        const amountClass = isExpense ? "financial-expense-text" : "financial-income-text";
        const amountPrefix = isExpense ? "" : "+";

        if (isExpense) {
            calculatedNetVisibleOutFlow += Number(record.amount) || 0;
        }
        tableHtmlRows +=`
            <tr data-transaction-id="${record.id}">
                <td class="td-date">${escapeHtml(record.date || "N/A")}</td>
                <td class="td-description font-medium">${escapeHtml(record.title)}</td>
                <td class="td-category">
                    <span class="category-chip">${escapeHtml(record.category)}</span>
                </td>
                <td class="td-type">
                    <span class="badge ${badgeClass}">${badgeText}</span>
                </td>
                <td class="td-amount text-right ${amountClass} font-semibold">
                    ${amountPrefix}${formatCurrency(record.amount)}
                </td>
                <td class="td-actions text-center">
                    <button type="button" class="table-row-action-button delete-record-button"
                        title="Delete record" aria-label="Delete ${escapeHtml(record.title)}"
                        data-delete-id="${record.id}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                </td>
            </tr>
             `;

    });
    transactionTableBody.innerHTML = tableHtmlRows;
    // Update bottom table total summay
    if (tableSummaryTotal) {
        tableSummaryTotal.textContent = formatCurrency(calculatedNetVisibleOutFlow);
    }
    // Attach click listeners to all delete buttons
    const deleteButtons = transactionTableBody.querySelectorAll(".delete-record-button");
    deleteButtons.forEach(button => {
        button.addEventListener("click", handleDeleteButtonClick);
    });
}

async function handleDeleteButtonClick(event) {
    const transactionId = event.currentTarget.dataset.deleteId;
    if (!transactionId || !confirm("Delete this transaction? This cannot be undone.")) {
        return;
    }

    try {
        await departmentDataService.deleteTransaction(transactionId);
    } catch (deleteError) {
        console.error("Failed to delete transaction:", deleteError);
        alert("The transaction could not be deleted. Check the connection and database rules.");
    }
}

/**
 * Escapes HTML characters to prevent XSS (cross-site-scripting) vulnerabilities
 * @param {string} rawString
 * @returns {string} sanitised string
 */
function escapeHtml(rawString) {
    if (typeof rawString !== "string") return rawString;
    return rawString
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
       
}

// Event Handlers 
// user interactions: adding records, deleting, adjusting budget, exporting CSV
/**
 * Handles submission of the transaction entry form
 * @param {Event} submitEvent
 */
async function handleTransactionFormSubmit(submitEvent) {
    submitEvent.preventDefault();

    // Extract values from input fields
    const title = transactionTitleInput.value.trim();
    const type = transactionTypeInput.value;
    const amount = parseFloat(transactionAmountInput.value);
    const category = transactionCategoryInput.value;
    const date = transactionDateInput.value;

    //form validation checks
    if (!title) {
        alert("please provide a description for this transaction.");
        transactionTitleInput.focus();
        return;
    }
    if (isNaN(amount) || amount <= 0) {
        alert("please enter a valid amount greater than zero.");
        transactionAmountInput.focus();
        return;
    }
    if (!category) {
        alert("please select a departmental category.");
        transactionCategoryInput.focus();
        return;
    }
    if (!date) {
        alert("Please select a valid transaction date.");
        transactionDateInput.focus();
        return;
    }    

    // Construct the clean transaction data objects
    const newTransactionObject = {
        title,
        type,
        amount,
        category,
        date
    };

    try {
        const savedTransaction = await departmentDataService.saveTransaction(newTransactionObject);
        activeTransactionList = [
            savedTransaction,
            ...activeTransactionList.filter((transaction) => transaction.id !== savedTransaction.id)
        ];
        renderDashboard();

        transactionEntryForm.reset();
        transactionDateInput.value = getTodayDateString();
        alert(`Transaction "${title}" was added to the dashboard. Firestore will sync it when the connection is available.`);
    } catch (saveError) {
        console.error("Failed to save transaction record:", saveError);
        alert("The transaction could not be saved. Check the connection and Firestore rules.");
    }
 }
/**
 * Handles deletion of a transaction record
 * @param {Event} clickEvent
 */
async function handleAdjustBudgetClick() {
    const formattedCurrentBudget = formatCurrency(activeAllocatedBudget);
    const promptResponse = prompt(
        `Enter the approved Departmental Budget Ceiling (Current: ${formattedCurrentBudget}):`,
        activeAllocatedBudget
    );
    if (promptResponse === null) return; //user pressed cancel

    const parsedNewBudget = parseFloat(promptResponse.replace(/,/g, ""));
     if (isNaN(parsedNewBudget) || parsedNewBudget <= 0) {
        alert("Please enter a valid positive number for the budget ceiling.");
        return;
    }
    try {
        await departmentDataService.saveAllocatedBudget(parsedNewBudget);
        alert(`Departmental Budget Ceiling updated to ${formatCurrency(parsedNewBudget)}. Firestore will sync it when the connection is available.`);
    } catch (saveError) {
        console.error("Failed to update the budget:", saveError);
        alert("The budget could not be saved. Check the connection and Firestore rules.");
    }
}

/**
 * Generates and downloads a clean microsoft Excel-compatible CSV file of the ledger
 */
function handleExportCsvClick() {
    if (activeTransactionList.length === 0) {
        alert("No transaction records available to export.");
        return;
    }
    // CSV Headers
    const csvHeaders = ["ID", "Date", "Description", "Category", "Type", "Amount (NGN)"];
    // format Rows
    const csvRows = activeTransactionList.map(item => [
        `"${item.id || ""}"`,
        `"${item.date || ""}"`,
        `"${(item.title || "").replace(/"/g, '""')}"`,
        `"${item.category || ""}"`,
        `"${item.type || ""}"`,
        item.amount || 0
    ]);
    // combines headers and rows
    const csvContent = [csvHeaders.join(","), ...csvRows.map(row => row.join(","))].join("\r\n");

    // Create a Blob and trigger automatic browser file download
    const blob = new Blob([csvContent], {type: "text/csv;charset=utf-8;"});
    const downloadUrl = URL.createObjectURL(blob);
    const tempDownloadLink = document.createElement("a");

    const exportFileName = `Departmental_ledger_Export_${getTodayDateString()}.csv`;
    tempDownloadLink.setAttribute("href", downloadUrl);
    tempDownloadLink.setAttribute("download", exportFileName);
    document.body.appendChild(tempDownloadLink);
    tempDownloadLink.click();
    document.body.removeChild(tempDownloadLink);
    URL.revokeObjectURL(downloadUrl);
}

/**
 * Updates the footer status badge with the Firestore connection state
 */
function updateSystemStatusBadge() {
    if (!footerStatusContainer) return;
    if (departmentDataService.isOnline()) {
        footerStatusContainer.className = "footer-status-badge";
        footerStatusContainer.innerHTML = `
             <span class="audit-status-indicator" style="background-color: #059669;" aria-hidden="true"></span>
             <span>System Status: ${offlineShellReady ? "Online — Firestore sync active; offline app ready" : "Online — preparing offline app cache"}</span>
             `;
    } else {
        footerStatusContainer.className = "footer-status-badge";
         footerStatusContainer.innerHTML = `
            <span class="audit-status-indicator" style="background-color: #bd0f32;" aria-hidden="true"></span>
            <span>System Status: Offline — ${offlineShellReady ? "using cached data; changes will sync when online" : "app cache is not ready; reconnect and reload"}</span>
        `;
    }
}

function initializeDashboard() {
    transactionDateInput.value = getTodayDateString();

    if (unsubscribeTransactions) unsubscribeTransactions();
    if (unsubscribeBudget) unsubscribeBudget();

    unsubscribeTransactions = departmentDataService.watchTransactions(
        (transactions) => {
            activeTransactionList = transactions;
            renderDashboard();
        },
        handleFirestoreError
    );
    unsubscribeBudget = departmentDataService.watchAllocatedBudget(
        (budget) => {
            activeAllocatedBudget = budget;
            renderDashboard();
        },
        handleFirestoreError
    );

    updateSystemStatusBadge();
}

function handleFirestoreError(error) {
    console.error("Firestore operation failed:", error);
    if (footerStatusContainer) {
        footerStatusContainer.innerHTML = `
            <span class="audit-status-indicator" style="background-color: #bd0f32;" aria-hidden="true"></span>
            <span>Firestore error: check database setup and security rules</span>
        `;
    }
}

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/service-worker.js")
        .then(async () => {
            await navigator.serviceWorker.ready;
            offlineShellReady = Boolean(navigator.serviceWorker.controller);
            updateSystemStatusBadge();
            console.log("Offline dashboard shell is ready.");
        })
        .catch((error) => {
            console.error("Could not register the offline dashboard shell:", error);
            if (signInError) {
                signInError.textContent = "Offline app setup failed. Connect to the internet, reload, and try again.";
                signInError.hidden = false;
            }
        });
} else {
    console.error("This browser does not support offline app caching.");
}

navigator.serviceWorker?.addEventListener("controllerchange", updateSystemStatusBadge);
window.addEventListener("online", updateSystemStatusBadge);
window.addEventListener("offline", updateSystemStatusBadge);

window.addEventListener("firestore-write-error", (event) => {
    const error = event.detail;
    console.error("Firestore could not sync a local change:", error);
    if (footerStatusContainer) {
        footerStatusContainer.innerHTML = `
            <span class="audit-status-indicator" style="background-color: #bd0f32;" aria-hidden="true"></span>
            <span>A Firestore change could not sync. Check your connection, account access, and rules.</span>
        `;
    }
    alert("A local change could not be saved to Firestore. Check your connection, account access, and database rules.");
});

transactionEntryForm.addEventListener("submit", handleTransactionFormSubmit);
adjustBudgetButton.addEventListener("click", handleAdjustBudgetClick);
exportCsvButton.addEventListener("click", handleExportCsvClick);
tableSearchInput.addEventListener("input", applyTableFiltersAndRender);
filterCategorySelect.addEventListener("change", applyTableFiltersAndRender);
filterTypeSelect.addEventListener("change", applyTableFiltersAndRender);

signInForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    signInError.hidden = true;
    signInButton.disabled = true;

    try {
        await signInWithEmailAndPassword(
            auth,
            signInEmailInput.value.trim(),
            signInPasswordInput.value
        );
        signInForm.reset();
    } catch (signInFailure) {
        console.error("Sign-in failed:", signInFailure);
        signInError.textContent = "Sign-in failed. Check your email and password, and confirm the account exists in Firebase.";
        signInError.hidden = false;
    } finally {
        signInButton.disabled = false;
    }
});

signOutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);
    } catch (signOutFailure) {
        console.error("Sign-out failed:", signOutFailure);
        alert("Sign out failed. Please try again.");
    }
});

setPersistence(auth, browserLocalPersistence)
    .then(() => {
        onAuthStateChanged(auth, (user) => {
            authPanel.hidden = Boolean(user);
            dashboardApp.hidden = !user;

            if (user) {
                initializeDashboard();
            } else {
                if (unsubscribeTransactions) unsubscribeTransactions();
                if (unsubscribeBudget) unsubscribeBudget();
                unsubscribeTransactions = undefined;
                unsubscribeBudget = undefined;
                activeTransactionList = [];
            }
        }, (authError) => {
            console.error("Could not restore the signed-in user:", authError);
            signInError.textContent = "The saved sign-in could not be restored. Connect to the internet and sign in again.";
            signInError.hidden = false;
        });
    })
    .catch((persistenceError) => {
        console.error("Could not enable persistent sign-in:", persistenceError);
        signInError.textContent = "This browser could not save your sign-in. Check browser storage settings and connect to the internet.";
        signInError.hidden = false;
    });

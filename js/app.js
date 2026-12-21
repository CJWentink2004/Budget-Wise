/* Browser-side dashboard behavior, local storage, forms, and charts. */
(function () {
  'use strict';

  const calculations = window.BudgetCalculations;
  const query = (selector, root = document) => root.querySelector(selector);
  const queryAll = (selector, root = document) => [...root.querySelectorAll(selector)];
  const storageKey = 'budgetwise.v1';
  const defaultDisplayName = 'Jordan';
  const defaultOccupation = 'Student';
  const occupations = [
    'Student',
    'Working Professional',
    'Part-Time Employee',
    'Self-Employed',
    'Unemployed / Looking for Work',
    'Retired',
    'Other'
  ];
  const today = new Date();

  const expenseCategories = [
    'Housing', 'Groceries', 'Transportation', 'Entertainment', 'Utilities',
    'Subscriptions', 'Education', 'Healthcare', 'Miscellaneous'
  ];
  const loanCategories = ['Student Loan - Federal', 'Student Loan - Private', 'Personal Loan', 'Auto Loan', 'Mortgage', 'Credit Card', 'Medical Debt', 'Business Loan', 'Other'];
  const chartColors = [
    '#82a88c', '#edbd94', '#8295a3', '#c8bb87', '#b7a6c7',
    '#d9a29a', '#9eb9b4', '#d1a974', '#a8b4a6'
  ];
  const categoryIcons = {
    Housing: '⌂',
    Groceries: '＋',
    Transportation: '↗',
    Entertainment: '♫',
    Utilities: 'ϟ',
    Subscriptions: '◉',
    Education: '▤',
    Healthcare: '✚',
    Miscellaneous: '·',
    Income: '↙'
  };

  let state = loadSavedData();
  let editingTransactionId = null;
  let editingDebtId = null;
  let editingGoalId = null;
  let showAllTransactions = false;
  let payoffStrategy = 'snowball';
  let cashflowChart = null;
  let spendingChart = null;
  let debtBreakdownChart = null;
  let editingPaymentLoanId = null;

  function dateToISO(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function monthKey(dateString) {
    const date = new Date(`${dateString}T12:00:00`);
    return `${date.getFullYear()}-${date.getMonth()}`;
  }

  function createEmptyData(profile = null) {
    return {
      profile: profile || {
        displayName: defaultDisplayName,
        occupation: defaultOccupation,
        otherDescription: ''
      },
      transactions: [],
      debts: [],
      loans: [],
      loanPayments: [],
      goals: []
    };
  }
  function isValidDate(dateString) {
    if (typeof dateString !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
      return false;
    }

    const parsedDate = new Date(`${dateString}T12:00:00`);
    return !Number.isNaN(parsedDate.getTime()) && dateToISO(parsedDate) === dateString;
  }

  // Ignore incomplete records left by older versions of the demo or manual edits.
  function cleanTransactions(items) {
    return items.filter((item) => {
      return item && !(typeof item.id === 'string' && item.id.startsWith('demo-')) &&
        typeof item.name === 'string' && item.name.trim() &&
        (item.type === 'income' || item.type === 'expense') &&
        Number.isFinite(Number(item.amount)) && Number(item.amount) > 0 &&
        isValidDate(item.date);
    }).map((item) => ({
      ...item,
      id: item.id || newId(),
      amount: Number(item.amount),
      date: item.date,
      category: item.type === 'income'
        ? 'Income'
        : expenseCategories.includes(item.category) ? item.category : 'Miscellaneous',
      frequency: item.type === 'income' && calculations.frequencyToMonthly[item.frequency]
        ? item.frequency
        : item.type === 'income' ? 'monthly' : null,
      kind: item.type === 'expense' && item.kind === 'fixed' ? 'fixed' : 'variable'
    }));
  }

  function cleanDebts(items) {
    return items.filter((item) => {
      return item && !(typeof item.id === 'string' && item.id.startsWith('demo-')) &&
        typeof item.name === 'string' && item.name.trim() &&
        Number.isFinite(Number(item.balance)) && Number(item.balance) > 0 &&
        Number.isFinite(Number(item.rate)) && Number(item.rate) >= 0 &&
        Number.isFinite(Number(item.minimum)) && Number(item.minimum) >= 0;
    }).map((item) => ({
      ...item,
      id: item.id || newId(),
      balance: Number(item.balance),
      rate: Number(item.rate),
      minimum: Number(item.minimum)
    }));
  }

  function cleanLoans(items) {
    return items.filter((loan) => loan && typeof loan.name === 'string' && loan.name.trim() &&
      Number.isFinite(Number(loan.balance)) && Number(loan.balance) >= 0 &&
      Number.isFinite(Number(loan.rate)) && Number(loan.rate) >= 0 &&
      Number.isFinite(Number(loan.minimum)) && Number(loan.minimum) >= 0)
      .map((loan) => ({
        ...loan, id: loan.id || newId(), name: loan.name.trim(),
        category: loanCategories.includes(loan.category) ? loan.category : 'Other',
        originalAmount: Math.max(Number(loan.originalAmount) || Number(loan.balance), Number(loan.balance)),
        balance: Number(loan.balance), rate: Number(loan.rate),
        requiredPayment: Math.max(0, Number(loan.requiredPayment ?? loan.minimum) || 0),
        minimum: Number(loan.minimum), termMonths: Math.max(0, Number(loan.termMonths) || 0),
        dueDate: isValidDate(loan.dueDate) ? loan.dueDate : '',
        startDate: isValidDate(loan.startDate) ? loan.startDate : '',
        lender: String(loan.lender || ''), notes: String(loan.notes || '')
      }));
  }
  function cleanLoanPayments(items, loans) {
    const ids = new Set(loans.map((loan) => loan.id));
    return items.filter((payment) => payment && ids.has(payment.loanId) && isValidDate(payment.date) &&
      Number(payment.amount) > 0 && Number.isFinite(Number(payment.amount)))
      .map((payment) => ({ ...payment, amount: Number(payment.amount),
        interestPaid: Math.max(0, Number(payment.interestPaid) || 0),
        principalPaid: Math.max(0, Number(payment.principalPaid) || 0),
        interestEstimated: Boolean(payment.interestEstimated) }));
  }

  function cleanGoals(items) {
    return items.filter((item) => {
      return item && !(typeof item.id === 'string' && item.id.startsWith('demo-')) &&
        typeof item.name === 'string' && item.name.trim() &&
        Number.isFinite(Number(item.target)) && Number(item.target) > 0 &&
        Number.isFinite(Number(item.current)) && Number(item.current) >= 0 &&
        isValidDate(item.date);
    }).map((item) => ({
      ...item,
      id: item.id || newId(),
      target: Number(item.target),
      current: Number(item.current),
      icon: item.icon || '✧'
    }));
  }

  // Start with empty finances, preserve saved entries, and discard only old demo records.
  function loadSavedData() {
    try {
      const storedData = localStorage.getItem(storageKey);
      if (storedData === null) {
        const emptyData = createEmptyData();
        localStorage.setItem(storageKey, JSON.stringify(emptyData));
        return emptyData;
      }

      const parsedData = JSON.parse(storedData || '{}');
      const savedProfile = parsedData.profile || {};
      const savedDisplayName = savedProfile.displayName;
      const savedOccupation = savedProfile.occupation;
      const loadedData = {
        profile: {
          displayName: typeof savedDisplayName === 'string' && savedDisplayName.trim()
            ? savedDisplayName.trim().slice(0, 30)
            : defaultDisplayName,
          occupation: occupations.includes(savedOccupation) ? savedOccupation : defaultOccupation,
          otherDescription: typeof savedProfile.otherDescription === 'string'
            ? savedProfile.otherDescription.trim().slice(0, 60)
            : ''
        },
        transactions: cleanTransactions(Array.isArray(parsedData.transactions) ? parsedData.transactions : []),
      loans: cleanLoans(Array.isArray(parsedData.loans) ? parsedData.loans :
        cleanDebts(Array.isArray(parsedData.debts) ? parsedData.debts : []).map((debt) => ({
          ...debt, category: 'Other', originalAmount: debt.balance, requiredPayment: debt.minimum
        }))),
      loanPayments: [],
        goals: cleanGoals(Array.isArray(parsedData.goals) ? parsedData.goals : [])
      };
      loadedData.loanPayments = cleanLoanPayments(Array.isArray(parsedData.loanPayments) ? parsedData.loanPayments : [], loadedData.loans);
      const containedDemoData = ['transactions', 'debts', 'goals', 'loans', 'loanPayments'].some((listName) =>
        Array.isArray(parsedData[listName]) && parsedData[listName].some((item) =>
          typeof item?.id === 'string' && item.id.startsWith('demo-')
        )
      );
      if (containedDemoData || !Array.isArray(parsedData.loans) || !Array.isArray(parsedData.loanPayments)) localStorage.setItem(storageKey, JSON.stringify(loadedData));
      return loadedData;
    } catch (error) {
      return createEmptyData();
    }
  }

  function saveData() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      return true;
    } catch (error) {
      showToast('Your browser could not save this change. Check available storage and try again.');
      return false;
    }
  }

  function escapeHTML(value) {
    const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value).replace(/[&<>"']/g, (character) => replacements[character]);
  }

  function getCurrentMonthExpenses() {
    const currentMonth = monthKey(dateToISO());
    return state.transactions.filter((transaction) =>
      transaction.type === 'expense' && monthKey(transaction.date) === currentMonth
    );
  }

  function getScheduledDebtPayment(dateString = dateToISO()) {
    const activeLoans = state.loans.filter((loan) => Number(loan.balance) > 0 &&
      (!loan.startDate || monthKey(loan.startDate) <= monthKey(dateString)));
    return calculations.monthlyDebtPayments(activeLoans);
  }

  // Recorded payments replace the planned amount for the same month, while
  // retaining any unpaid portion of the planned obligation.
  function getDebtExpenseForMonth(dateString = dateToISO()) {
    const month = monthKey(dateString);
    return state.loans.reduce((total, loan) => {
      const active = !loan.startDate || monthKey(loan.startDate) <= month;
      const scheduled = active && Number(loan.balance) > 0
        ? Math.max(Number(loan.requiredPayment) || 0, Number(loan.minimum) || 0)
        : 0;
      const recorded = state.loanPayments
        .filter((payment) => payment.loanId === loan.id && monthKey(payment.date) === month)
        .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      return total + Math.max(scheduled, recorded);
    }, 0);
  }

  function getMonthlyExpensesTotal() {
    return calculations.monthlyExpenses(getCurrentMonthExpenses()) + getDebtExpenseForMonth();
  }

  function showToast(message) {
    const existingToast = query('.toast');
    if (existingToast) existingToast.remove();

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.append(toast);
    setTimeout(() => toast.remove(), 2600);
  }

  function renderDashboard() {
    if (document.body.dataset.page === 'savings') {
      renderSavingsPage();
      return;
    }

    const displayName = state.profile.displayName;
    const profileSituation = state.profile.occupation === 'Other'
      ? state.profile.otherDescription || 'Other'
      : state.profile.occupation;
    const monthlyIncome = calculations.monthlyIncome(state.transactions);
    const monthlyExpenses = getMonthlyExpensesTotal();
    const availableBalance = monthlyIncome - monthlyExpenses;
    const totalSavings = calculations.totalSavings(state.goals);
    const incomeSources = state.transactions.filter((item) => item.type === 'income').length;
    const expenseCount = getCurrentMonthExpenses().length;
    const totalDebt = calculations.totalDebt(state.loans);

    query('#monthly-income').textContent = calculations.money(monthlyIncome);
    query('#monthly-expenses').textContent = calculations.money(monthlyExpenses);
    query('#monthly-balance').textContent = calculations.money(availableBalance);
    query('#monthly-balance').style.color = availableBalance < 0 ? '#b5735f' : '';
    query('#total-savings').textContent = calculations.money(totalSavings);
    query('#total-debt').textContent = calculations.money(totalDebt);
    query('#welcome-name').textContent = displayName;
    query('#profile-name').textContent = displayName;
    query('#profile-situation').textContent = profileSituation;
    query('#profile-avatar').textContent = displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');

    query('#income-note').textContent = incomeSources
      ? `${incomeSources} income source${incomeSources === 1 ? '' : 's'} added`
      : 'No income sources added yet.';
    const hasLoanObligations = getDebtExpenseForMonth() > 0;
    query('#expense-note').textContent = expenseCount
      ? `${expenseCount} expense${expenseCount === 1 ? '' : 's'} this month${hasLoanObligations ? ' · loan payments included' : ''}`
      : hasLoanObligations ? 'No expenses added yet · loan payments included' : 'No expenses added yet.';
    query('#balance-note').textContent = availableBalance < 0
      ? 'You are over monthly income'
      : 'Income after expenses';
    query('#savings-note').textContent = state.goals.length
      ? `${state.goals.length} active savings goal${state.goals.length === 1 ? '' : 's'}`
      : 'No savings goals added yet.';

    renderBudget(monthlyIncome, monthlyExpenses, availableBalance);
    renderTransactions();
    renderSpendingChart(monthlyExpenses);
    renderCashflowChart();
    renderDebts();
    renderLoanManagement();
    renderSavingsGoals();
    renderRecommendations();
  }

  function renderSavingsPage() {
    const displayName = state.profile.displayName;
    query('#profile-name').textContent = displayName;
    query('#profile-situation').textContent = state.profile.occupation === 'Other'
      ? state.profile.otherDescription || 'Other'
      : state.profile.occupation;
    query('#profile-avatar').textContent = displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
    renderSavingsGoals();
  }

  // Chart.js is an optional enhancement on the initial render. If its async
  // request finishes later, fill in the charts without re-rendering the page.
  window.addEventListener('budgetwise:chart-ready', () => {
    if (document.body.dataset.page === 'savings' || !window.Chart) return;
    renderSpendingChart(getMonthlyExpensesTotal());
    renderCashflowChart();
    renderDebtBreakdownChart();
  });

  function renderBudget(income, expenses, balance) {
    const spendingPercent = income > 0 ? Math.round((expenses / income) * 100) : 0;
    const progress = query('#budget-progress');
    const status = query('#budget-status');
    const statusDot = query('#budget-status-dot');

    query('#budget-used').textContent = calculations.money(expenses);
    query('#budget-income').textContent = calculations.money(income);
    progress.style.width = `${Math.min(100, Math.max(0, spendingPercent))}%`;
    progress.style.background = spendingPercent > 100
      ? '#d08c70'
      : spendingPercent > 80 ? '#d4aa6c' : '';
    query('#budget-percent').textContent = `${spendingPercent}%`;
    query('#budget-spent-small').textContent = calculations.money(expenses);
    query('#budget-left').textContent = calculations.money(Math.max(0, balance));

    if (!income) {
      status.textContent = 'Add income to get started';
      status.style.color = '';
      statusDot.style.background = '#b8c0ba';
    } else if (balance < 0) {
      status.textContent = 'Spending is above income';
      status.style.color = '#c15e57';
      statusDot.style.background = '#d08c70';
    } else if (spendingPercent > 80) {
      status.textContent = 'You are close to your limit';
      status.style.color = '#b7823e';
      statusDot.style.background = '#d2aa6d';
    } else {
      status.textContent = 'You are within your budget';
      status.style.color = '#40865b';
      statusDot.style.background = '#8eae91';
    }
  }

  function renderTransactions() {
    const sortedTransactions = [...state.transactions]
      .sort((first, second) => second.date.localeCompare(first.date));
    const visibleTransactions = showAllTransactions
      ? sortedTransactions
      : sortedTransactions.slice(0, 5);

    query('#transaction-list').innerHTML = visibleTransactions.map((transaction) => {
      const category = transaction.type === 'income' ? 'Income' : transaction.category;
      const icon = categoryIcons[category] || '·';
      const typeLabel = transaction.type === 'income'
        ? `Income · ${transaction.frequency}`
        : transaction.category;
      const fixedLabel = transaction.type === 'expense' && transaction.kind === 'fixed'
        ? ' · Fixed'
        : '';
      const dateLabel = new Date(`${transaction.date}T12:00:00`).toLocaleDateString('en-US', {
        month: 'short', day: 'numeric'
      });
      const sign = transaction.type === 'income' ? '+' : '−';
      const expenseClass = transaction.type === 'expense' ? 'negative' : '';

      return `<tr>
        <td><span class="transaction-name"><i class="transaction-icon ${transaction.type}">${icon}</i>${escapeHTML(transaction.name)}</span></td>
        <td>${escapeHTML(typeLabel)}${fixedLabel}</td>
        <td>${dateLabel}</td>
        <td class="amount ${expenseClass}">${sign}${calculations.preciseMoney(transaction.amount)}</td>
        <td>
          <button class="row-actions" data-edit-transaction="${transaction.id}" aria-label="Edit ${escapeHTML(transaction.name)}">✎</button>
          <button class="row-actions" data-delete-transaction="${transaction.id}" aria-label="Delete ${escapeHTML(transaction.name)}">×</button>
        </td>
      </tr>`;
    }).join('');

    query('#transaction-empty').hidden = sortedTransactions.length > 0;
    query('#view-transactions').textContent = showAllTransactions ? 'Show recent ↑' : 'View all →';
  }

  function renderSpendingChart(monthlyExpenses) {
    const categoryTotals = {};
    getCurrentMonthExpenses().forEach((expense) => {
      categoryTotals[expense.category] = (categoryTotals[expense.category] || 0) + Number(expense.amount);
    });
    const debtPayments = getDebtExpenseForMonth();
    if (debtPayments) categoryTotals['Debt payments'] = debtPayments;

    const categories = Object.entries(categoryTotals)
      .sort((first, second) => second[1] - first[1])
      .slice(0, 5);
    query('#donut-total').textContent = calculations.money(monthlyExpenses);
    query('#category-legend').innerHTML = categories.length
      ? categories.map(([category, amount], index) => `<div class="category-item">
          <i style="background:${chartColors[index]}"></i>
          <span>${escapeHTML(category)}</span>
          <strong>${calculations.money(amount)}</strong>
        </div>`).join('')
      : '<div class="category-item" style="grid-column:1/-1;color:#334155">Add expenses to see your breakdown.</div>';

    if (!window.Chart) return;

    const labels = categories.length ? categories.map(([category]) => category) : ['No spending yet'];
    const amounts = categories.length ? categories.map(([, amount]) => amount) : [0];
    const segmentColors = categories.length
      ? categories.map((_, index) => chartColors[index])
      : ['#e9eeea'];

    if (!spendingChart) {
      spendingChart = new Chart(query('#spending-canvas'), {
        type: 'doughnut',
        data: {
          labels,
          datasets: [{
            data: amounts,
            backgroundColor: segmentColors,
            borderWidth: 0,
            hoverOffset: 4
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '76%',
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (item) => `${item.label}: ${calculations.preciseMoney(item.raw)}`
              }
            }
          }
        }
      });
      return;
    }

    spendingChart.data.labels = labels;
    spendingChart.data.datasets[0].data = amounts;
    spendingChart.data.datasets[0].backgroundColor = segmentColors;
    spendingChart.update();
  }

  function renderCashflowChart() {
    const monthCount = Number(query('#chart-period').value || 6);
    const monthlyValues = [];

    for (let offset = monthCount - 1; offset >= 0; offset -= 1) {
      const monthDate = new Date(today.getFullYear(), today.getMonth() - offset, 1);
      const selectedMonth = `${monthDate.getFullYear()}-${monthDate.getMonth()}`;
      const monthTransactions = state.transactions.filter((transaction) =>
        monthKey(transaction.date) === selectedMonth
      );
      const income = calculations.monthlyIncome(
        monthTransactions.filter((transaction) => transaction.type === 'income')
      );
      const includeScheduledPayments = monthDate.getFullYear() === today.getFullYear() && monthDate.getMonth() === today.getMonth();
      const expenses = calculations.monthlyExpenses(
        monthTransactions.filter((transaction) => transaction.type === 'expense')
      ) + (includeScheduledPayments ? getDebtExpenseForMonth() : 0);

      monthlyValues.push({
        label: monthDate.toLocaleDateString('en-US', { month: 'short' }),
        income,
        expenses
      });
    }

    if (!window.Chart) {
      query('#cashflow-canvas').hidden = true;
      const fallback = query('#cashflow-fallback');
      fallback.hidden = false;
      fallback.textContent = state.transactions.length || state.loans.length
        ? 'Charts need an internet connection to load. Your saved information is still available.'
        : 'No income or expense data yet. Add a transaction to start your cash flow chart.';
      return;
    }

    query('#cashflow-canvas').hidden = false;
    query('#cashflow-fallback').hidden = true;
    const labels = monthlyValues.map((month) => month.label);
    const incomeValues = monthlyValues.map((month) => month.income);
    const expenseValues = monthlyValues.map((month) => month.expenses);

    if (!cashflowChart) {
      cashflowChart = new Chart(query('#cashflow-canvas'), {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Income',
              data: incomeValues,
              backgroundColor: '#66a17a',
              borderRadius: 4,
              maxBarThickness: 16
            },
            {
              label: 'Expenses',
              data: expenseValues,
              backgroundColor: '#d77a70',
              borderRadius: 4,
              maxBarThickness: 16
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: '#96a1aa', font: { family: 'DM Sans', size: 9 } }
            },
            y: {
              beginAtZero: true,
              border: { display: false, dash: [3, 3] },
              grid: { color: '#edf0f2' },
              ticks: {
                color: '#96a1aa',
                font: { family: 'DM Sans', size: 8 },
                callback: (value) => calculations.money(value)
              }
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (item) => `${item.dataset.label}: ${calculations.preciseMoney(item.raw)}`
              }
            }
          }
        }
      });
      return;
    }

    cashflowChart.data.labels = labels;
    cashflowChart.data.datasets[0].data = incomeValues;
    cashflowChart.data.datasets[1].data = expenseValues;
    cashflowChart.update();
  }

  function renderDebts() {
    const totalDebt = calculations.totalDebt(state.loans);
    const orderedDebts = calculations.payoffOrder(state.loans, payoffStrategy);
    query('#debt-total').textContent = calculations.money(totalDebt);
    query('#debt-count').textContent = `${state.loans.length} debt${state.loans.length === 1 ? '' : 's'}`;
    query('#debt-summary-note').textContent = state.loans.length
      ? `${state.loans.length} debt${state.loans.length === 1 ? '' : 's'} tracked`
      : 'No debts added yet.';

    query('#debt-list').innerHTML = orderedDebts.length ? orderedDebts.map((debt) => `<div class="debt-item">
      <strong>${escapeHTML(debt.name)}</strong>
      <span>${Number(debt.rate).toFixed(1)}% APR · ${calculations.money(debt.minimum)}/mo min</span>
      <span class="debt-balance">${calculations.money(debt.balance)}
        <button class="row-actions" data-edit-debt="${debt.id}" aria-label="Edit ${escapeHTML(debt.name)}">✎</button>
        <button class="row-actions" data-delete-debt="${debt.id}" aria-label="Delete ${escapeHTML(debt.name)}">×</button>
      </span>
    </div>`).join('') : '<div class="debt-empty">No debts added yet.</div>';

    const payoffTip = query('#payoff-tip');
    if (orderedDebts.length) {
      const focusDebt = orderedDebts[0];
      const strategyName = payoffStrategy === 'snowball' ? 'Snowball' : 'Avalanche';
      const strategyGuidance = payoffStrategy === 'snowball'
        ? 'Pay minimums on all debts, then send extra money to your smallest balance.'
        : 'Pay minimums on all debts, then direct extra money to your highest interest rate.';
      payoffTip.innerHTML = `<span class="tip-icon">✦</span><div>
        <strong>${strategyName} focus: ${escapeHTML(focusDebt.name)}</strong>
        <p>${strategyGuidance} Keep making minimum payments on every account.</p>
      </div>`;
    } else {
      payoffTip.innerHTML = '<span class="tip-icon">✦</span><div><strong>Pick your payoff strategy</strong><p>Add debts to see snowball and avalanche guidance.</p></div>';
    }

    queryAll('.strategy-button').forEach((button) => {
      button.classList.toggle('selected', button.dataset.strategy === payoffStrategy);
    });
  }

  function renderLoanManagement() {
    if (!query('#loan-cards')) return;
    const monthlyDebt = getScheduledDebtPayment();
    const monthlyIncome = calculations.monthlyIncome(state.transactions);
    const income = calculations.monthlyIncome(state.transactions);
    const expenses = calculations.monthlyExpenses(getCurrentMonthExpenses()) + getDebtExpenseForMonth();
    query('#loan-total-outstanding').textContent = calculations.money(calculations.totalDebt(state.loans));
    query('#loan-monthly-obligations').textContent = calculations.money(monthlyDebt);
    query('#loan-monthly-income').textContent = calculations.money(monthlyIncome);
    query('#loan-monthly-expenses').textContent = calculations.money(expenses);
    query('#loan-disposable').textContent = calculations.money(income - expenses);
    query('#loan-dti').textContent = `${income ? (monthlyDebt / income * 100).toFixed(1) : '0.0'}%`;
    query('#loan-income-allocation').textContent = `${income ? (monthlyDebt / income * 100).toFixed(1) : '0.0'}%`;
    query('#loan-interest-total').textContent = calculations.money(state.loanPayments.reduce((sum, payment) => sum + Number(payment.interestPaid || 0), 0));
    query('#loan-cards').innerHTML = state.loans.length ? state.loans.map((loan) => {
      const original = Math.max(Number(loan.originalAmount) || 0, Number(loan.balance));
      const paidPercent = original ? Math.min(100, Math.max(0, (1 - loan.balance / original) * 100)) : 0;
      const payoffMonths = calculations.payoffMonths(loan);
      const payoffText = payoffMonths === null ? 'Payment may not cover estimated interest' :
        payoffMonths === 0 ? 'Paid off' : `Estimated payoff: ${new Date(today.getFullYear(), today.getMonth() + payoffMonths, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
      const dueStatus = loan.dueDate ? getLoanDueStatus(loan) : null;
      const termText = loan.termMonths ? `${loan.termMonths >= 12 && loan.termMonths % 12 === 0 ? `${loan.termMonths / 12} yr` : `${loan.termMonths} mo`} term` : 'Term not set';
      const startText = loan.startDate ? `Started ${new Date(`${loan.startDate}T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}` : 'Start date not set';
      return `<article class="loan-card"><div class="loan-card-heading"><div><span class="loan-category">${escapeHTML(loan.category)}</span><h3>${escapeHTML(loan.name)}</h3><p>${escapeHTML(loan.lender || 'Lender not specified')}</p></div><div class="loan-card-actions"><button class="button button-small button-secondary" data-loan-payment="${loan.id}" ${loan.balance <= 0 ? 'disabled' : ''}>Record payment</button><button class="row-actions" data-edit-debt="${loan.id}" aria-label="Edit ${escapeHTML(loan.name)}">✎</button><button class="row-actions" data-delete-debt="${loan.id}" aria-label="Delete ${escapeHTML(loan.name)}">×</button></div></div><div class="loan-balance-row"><div><small>Current balance</small><strong>${calculations.money(loan.balance)}</strong></div><div><small>Original amount</small><strong>${calculations.money(original)}</strong></div></div><div class="loan-progress"><span style="width:${paidPercent}%"></span></div><p class="loan-progress-caption">${paidPercent.toFixed(0)}% of original balance paid</p><div class="loan-details"><span>${Number(loan.rate).toFixed(2)}% APR</span><span>${calculations.money(Math.max(loan.requiredPayment, loan.minimum))}/mo required</span><span>Minimum ${calculations.money(loan.minimum)}</span><span>${termText}</span><span>${startText}</span></div><div class="loan-footnote"><span>${payoffText}</span>${dueStatus ? `<strong class="due-${dueStatus.kind}">${dueStatus.label}</strong>` : ''}</div>${loan.notes ? `<p class="loan-notes">${escapeHTML(loan.notes)}</p>` : ''}</article>`;
    }).join('') : '<div class="loan-empty">No loans or debts added yet. Add your first account to include planned payments in your budget.</div>';

    const history = [...state.loanPayments].sort((a, b) => b.date.localeCompare(a.date));
    query('#loan-payment-history').innerHTML = history.length ? history.map((payment) => {
      const loan = state.loans.find((item) => item.id === payment.loanId);
      return `<tr><td>${escapeHTML(loan?.name || 'Loan')}</td><td>${new Date(`${payment.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</td><td>${calculations.money(payment.amount)}</td><td>${calculations.money(payment.principalPaid)}</td><td>${calculations.money(payment.interestPaid)} ${payment.interestEstimated ? '<small class="estimate-label">Est.</small>' : '<small class="actual-label">Actual</small>'}</td><td>${escapeHTML(payment.notes || '—')}</td></tr>`;
    }).join('') : '<tr><td colspan="6" class="loan-empty-cell">No loan payments recorded yet.</td></tr>';
    renderDebtBreakdownChart();
  }

  function getLoanDueStatus(loan) {
    const day = Number(loan.dueDate.split('-')[2]);
    const dueDay = Math.min(day, new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate());
    const due = new Date(today.getFullYear(), today.getMonth(), dueDay);
    const paidThisMonth = state.loanPayments.some((payment) => payment.loanId === loan.id && monthKey(payment.date) === monthKey(dateToISO()));
    if (!paidThisMonth && due < new Date(today.getFullYear(), today.getMonth(), today.getDate())) return { kind: 'overdue', label: 'Payment may be overdue' };
    if (due < new Date(today.getFullYear(), today.getMonth(), today.getDate())) due.setMonth(due.getMonth() + 1);
    const days = Math.ceil((due - today) / 86400000);
    return { kind: days <= 7 ? 'soon' : 'upcoming', label: `Due ${due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` };
  }

  function renderDebtBreakdownChart() {
    const canvas = query('#loan-breakdown-canvas');
    if (!canvas || !window.Chart || !query('#loan-management').getClientRects().length) return;
    const categoryTotals = {};
    state.loans.forEach((loan) => { categoryTotals[loan.category] = (categoryTotals[loan.category] || 0) + loan.balance; });
    const labels = Object.keys(categoryTotals);
    const values = labels.map((label) => categoryTotals[label]);
    const colors = ['#527d68', '#d4aa6c', '#8b9ca6', '#bc8d7a', '#8295a3', '#9eb9b4', '#c8bb87', '#b7a6c7', '#a8b4a6'];
    if (!debtBreakdownChart) debtBreakdownChart = new Chart(canvas, { type: 'doughnut', data: { labels: labels.length ? labels : ['No debt yet'], datasets: [{ data: values.length ? values : [0], backgroundColor: labels.length ? colors.slice(0, labels.length) : ['#e9eeea'], borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } } });
    else { debtBreakdownChart.data.labels = labels.length ? labels : ['No debt yet']; debtBreakdownChart.data.datasets[0].data = values.length ? values : [0]; debtBreakdownChart.data.datasets[0].backgroundColor = labels.length ? colors.slice(0, labels.length) : ['#e9eeea']; debtBreakdownChart.update(); }
  }

  function renderSavingsGoals() {
    query('#goals-empty').hidden = state.goals.length > 0;
    query('#goals-list').innerHTML = state.goals.map((goal) => {
      const progress = Math.min(100, Math.round((Number(goal.current) / Number(goal.target)) * 100));
      const monthlyNeed = calculations.goalMonthlyNeed(goal);

      return `<div class="goal-item">
        <span class="goal-emoji">${escapeHTML(goal.icon || '✧')}</span>
        <div class="goal-content">
          <div class="goal-title-row"><strong>${escapeHTML(goal.name)}</strong><span>${calculations.money(goal.current)} / ${calculations.money(goal.target)}</span></div>
          <div class="goal-track"><span style="width:${progress}%"></span></div>
          <div class="goal-sub"><span>${progress}% saved</span><span>${calculations.money(monthlyNeed)}/mo to target</span></div>
        </div>
        <span class="goal-actions">
          <button class="goal-more" data-goal-edit="${goal.id}" aria-label="Edit ${escapeHTML(goal.name)}">✎</button>
          <button class="goal-more" data-goal-delete="${goal.id}" aria-label="Delete ${escapeHTML(goal.name)}">×</button>
        </span>
      </div>`;
    }).join('');
  }

  function renderRecommendations() {
    const cards = window.BudgetGuide.recommendations(state);
    query('#recommendations').innerHTML = cards.map((card) => `<article class="recommendation">
      <div class="recommendation-top">${card.icon}<span>YOUR MONEY GUIDE</span></div>
      <strong>${escapeHTML(card.body)}</strong>
    </article>`).join('');
  }

  function populateExpenseCategories() {
    query('#entry-category').innerHTML = expenseCategories
      .map((category) => `<option>${category}</option>`)
      .join('');
  }

  function updateTransactionFields() {
    const isIncome = query('#entry-type').value === 'income';
    query('.income-frequency').hidden = !isIncome;
    query('.expense-kind').hidden = isIncome;
  }

  function openTransactionDialog(transaction = null) {
    editingTransactionId = transaction ? transaction.id : null;
    const form = query('#entry-form');
    form.reset();
    form.elements.date.value = transaction?.date || dateToISO();
    form.elements.name.value = transaction?.name || '';
    form.elements.type.value = transaction?.type || 'expense';
    form.elements.amount.value = transaction?.amount ?? '';
    form.elements.category.value = transaction?.category || expenseCategories[0];
    form.elements.frequency.value = transaction?.frequency || 'monthly';
    form.elements.kind.value = transaction?.kind || 'variable';

    query('#entry-title').textContent = transaction ? 'Edit transaction' : 'Add transaction';
    query('#entry-kicker').textContent = transaction ? 'UPDATE YOUR PLAN' : 'ADD TO YOUR PLAN';
    query('#entry-submit').textContent = transaction ? 'Save changes' : 'Save transaction';
    updateTransactionFields();
    query('#entry-dialog').showModal();
  }

  function openDebtDialog(debt = null) {
    editingDebtId = debt ? debt.id : null;
    const form = query('#debt-form');
    form.reset();
    form.elements.name.value = debt?.name || '';
    form.elements.category.value = debt?.category || 'Other';
    form.elements.originalAmount.value = debt?.originalAmount ?? debt?.balance ?? '';
    form.elements.balance.value = debt?.balance ?? '';
    form.elements.rate.value = debt?.rate ?? '';
    form.elements.requiredPayment.value = debt?.requiredPayment ?? debt?.minimum ?? '';
    form.elements.minimum.value = debt?.minimum ?? '';
    form.elements.dueDate.value = debt?.dueDate || '';
    form.elements.term.value = debt?.termMonths ? String(debt.termMonths / (form.elements.termUnit.value === 'years' ? 12 : 1)) : '';
    form.elements.startDate.value = debt?.startDate || '';
    form.elements.lender.value = debt?.lender || '';
    form.elements.notes.value = debt?.notes || '';
    query('#debt-dialog h2').textContent = debt ? 'Edit loan or debt' : 'Add a loan or debt';
    query('#debt-dialog .dialog-actions .button-primary').textContent = debt ? 'Save changes' : 'Add account';
    query('#debt-dialog').showModal();
  }

  function openGoalDialog(goal = null) {
    editingGoalId = goal ? goal.id : null;
    const form = query('#goal-form');
    form.reset();
    form.elements.name.value = goal?.name || '';
    form.elements.target.value = goal?.target ?? '';
    form.elements.current.value = goal?.current ?? 0;
    form.elements.date.min = goal ? '' : dateToISO();
    form.elements.date.value = goal?.date || dateToISO(
      new Date(today.getFullYear(), today.getMonth() + 6, today.getDate())
    );
    query('#goal-dialog h2').textContent = goal ? 'Edit savings goal' : 'Create a savings goal';
    query('#goal-dialog .dialog-actions .button-primary').textContent = goal ? 'Save changes' : 'Create goal';
    query('#goal-dialog').showModal();
  }

  function openProfileDialog() {
    const form = query('#profile-form');
    form.reset();
    form.elements.displayName.value = state.profile.displayName;
    form.elements.occupation.value = state.profile.occupation;
    form.elements.otherDescription.value = state.profile.otherDescription;
    updateOtherOccupationField();
    query('#profile-dialog').showModal();
    form.elements.displayName.focus();
  }

  function updateOtherOccupationField() {
    const isOther = query('#profile-occupation').value === 'Other';
    const descriptionField = query('#other-occupation-field');
    const descriptionInput = query('#other-occupation-description');

    descriptionField.hidden = !isOther;
    descriptionInput.required = isOther;
    if (!isOther) descriptionInput.value = '';
  }

  function getFormValues(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  function newId() {
    return window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : `entry-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function handleTransactionSubmit(event) {
    event.preventDefault();
    const formValues = getFormValues(event.currentTarget);
    const transaction = {
      id: editingTransactionId || newId(),
      name: formValues.name.trim(),
      type: formValues.type,
      amount: Number(formValues.amount),
      category: formValues.type === 'income' ? 'Income' : formValues.category,
      date: formValues.date,
      frequency: formValues.type === 'income' ? formValues.frequency : null,
      kind: formValues.type === 'expense' ? formValues.kind : null
    };

    if (editingTransactionId) {
      state.transactions = state.transactions.map((existing) =>
        existing.id === editingTransactionId ? transaction : existing
      );
    } else {
      state.transactions.push(transaction);
    }

    const wasEditing = Boolean(editingTransactionId);
    saveData();
    query('#entry-dialog').close();
    renderDashboard();
    showToast(wasEditing ? 'Transaction updated.' : 'Transaction added.');
  }

  function handleDebtSubmit(event) {
    event.preventDefault();
    const formValues = getFormValues(event.currentTarget);
    const debt = {
      id: editingDebtId || newId(),
      name: formValues.name.trim(),
      category: formValues.category,
      originalAmount: Number(formValues.originalAmount),
      balance: Number(formValues.balance),
      rate: Number(formValues.rate),
      requiredPayment: Number(formValues.requiredPayment),
      minimum: Number(formValues.minimum),
      dueDate: formValues.dueDate || '',
      termMonths: Number(formValues.term) * (formValues.termUnit === 'years' ? 12 : 1),
      startDate: formValues.startDate || '', lender: formValues.lender.trim(), notes: formValues.notes.trim()
    };

    if (!debt.name || debt.balance < 0 || debt.originalAmount < debt.balance || debt.rate < 0 || debt.minimum < 0 || debt.requiredPayment < 0) {
      showToast('Check the loan details: balances and payments must be valid, and original amount must cover the balance.');
      return;
    }

    if (editingDebtId) {
      state.loans = state.loans.map((existing) => existing.id === editingDebtId ? debt : existing);
    } else {
      state.loans.push(debt);
    }

    const wasEditing = Boolean(editingDebtId);
    saveData();
    query('#debt-dialog').close();
    renderDashboard();
    showToast(wasEditing ? 'Loan updated.' : 'Loan added to your tracker.');
  }

  function openPaymentDialog(loanId) {
    const form = query('#payment-form');
    const loan = state.loans.find((item) => item.id === loanId);
    if (!loan) return;
    editingPaymentLoanId = loanId;
    form.reset(); form.elements.date.value = dateToISO();
    form.elements.amount.removeAttribute('max');
    query('#payment-loan-name').textContent = `${loan.name} · ${calculations.money(loan.balance)} balance`;
    query('#payment-dialog').showModal();
  }

  function handlePaymentSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = getFormValues(form);
    const loan = state.loans.find((item) => item.id === editingPaymentLoanId);
    if (!loan || !isValidDate(values.date) || values.date > dateToISO() || (loan.startDate && values.date < loan.startDate) || Number(values.amount) <= 0) { showToast('Enter a valid payment date and positive amount.'); return; }
    const previous = [...state.loanPayments].filter((p) => p.loanId === loan.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    const days = previous ? Math.max(1, Math.round((new Date(`${values.date}T12:00:00`) - new Date(`${previous.date}T12:00:00`)) / 86400000)) : 30;
    const enteredInterest = values.interestPaid !== '';
    const interestPaid = enteredInterest ? Number(values.interestPaid) : loan.balance * (loan.rate / 100) * days / 365;
    if (interestPaid < 0 || interestPaid > Number(values.amount) || Number(values.amount) > loan.balance + interestPaid) { showToast('The payment must cover its interest and cannot exceed the remaining balance plus interest.'); return; }
    const principalPaid = Math.min(loan.balance, Number(values.amount) - interestPaid);
    state.loanPayments.push({ id: newId(), loanId: loan.id, date: values.date, amount: Number(values.amount), interestPaid, principalPaid, interestEstimated: !enteredInterest, notes: values.notes.trim() });
    loan.balance = Math.max(0, loan.balance - principalPaid);
    saveData(); query('#payment-dialog').close(); renderDashboard(); showToast('Loan payment recorded.');
  }

  function handleGoalSubmit(event) {
    event.preventDefault();
    const formValues = getFormValues(event.currentTarget);
    const existingGoal = state.goals.find((goal) => goal.id === editingGoalId);
    const goal = {
      id: editingGoalId || newId(),
      name: formValues.name.trim(),
      target: Number(formValues.target),
      current: Number(formValues.current),
      date: formValues.date,
      icon: existingGoal?.icon || ['✈', '⌂', '✦', '◎'][state.goals.length % 4]
    };

    if (editingGoalId) {
      state.goals = state.goals.map((existing) => existing.id === editingGoalId ? goal : existing);
    } else {
      state.goals.push(goal);
    }

    const wasEditing = Boolean(editingGoalId);
    saveData();
    query('#goal-dialog').close();
    renderDashboard();
    showToast(wasEditing ? 'Savings goal updated.' : 'Savings goal created.');
  }

  function handleProfileSubmit(event) {
    event.preventDefault();
    const formValues = getFormValues(event.currentTarget);
    const displayName = formValues.displayName.trim();
    if (!displayName) return;

    state.profile = {
      displayName,
      occupation: formValues.occupation,
      otherDescription: formValues.occupation === 'Other'
        ? formValues.otherDescription.trim()
        : ''
    };
    saveData();
    query('#profile-dialog').close();
    renderDashboard();
    showToast('Profile updated.');
  }

  function handleTransactionListClick(event) {
    const deleteButton = event.target.closest('[data-delete-transaction]');
    if (deleteButton) {
      state.transactions = state.transactions.filter(
        (transaction) => transaction.id !== deleteButton.dataset.deleteTransaction
      );
      saveData();
      renderDashboard();
      showToast('Transaction deleted.');
      return;
    }

    const editButton = event.target.closest('[data-edit-transaction]');
    if (editButton) {
      const transaction = state.transactions.find(
        (item) => item.id === editButton.dataset.editTransaction
      );
      if (transaction) openTransactionDialog(transaction);
    }
  }

  function handleDebtListClick(event) {
    const editButton = event.target.closest('[data-edit-debt]');
    if (editButton) {
      const debt = state.loans.find((item) => item.id === editButton.dataset.editDebt);
      if (debt) openDebtDialog(debt);
      return;
    }

    const deleteButton = event.target.closest('[data-delete-debt]');
    if (deleteButton) {
      state.loans = state.loans.filter((debt) => debt.id !== deleteButton.dataset.deleteDebt);
      state.loanPayments = state.loanPayments.filter((payment) => payment.loanId !== deleteButton.dataset.deleteDebt);
      saveData();
      renderDashboard();
      showToast('Debt removed.');
      return;
    }
    const paymentButton = event.target.closest('[data-loan-payment]');
    if (paymentButton) openPaymentDialog(paymentButton.dataset.loanPayment);
  }

  function handleGoalListClick(event) {
    const editButton = event.target.closest('[data-goal-edit]');
    if (editButton) {
      const goal = state.goals.find((item) => item.id === editButton.dataset.goalEdit);
      if (goal) openGoalDialog(goal);
      return;
    }

    const deleteButton = event.target.closest('[data-goal-delete]');
    if (deleteButton) {
      state.goals = state.goals.filter((goal) => goal.id !== deleteButton.dataset.goalDelete);
      saveData();
      renderDashboard();
      showToast('Savings goal removed.');
    }
  }

  function clearFinancialData() {
    const confirmed = window.confirm(
      'Clear all income, expenses, loans, payment history, and savings goals saved in this browser? Your profile will be kept.'
    );
    if (!confirmed) return;

    state = createEmptyData(state.profile);
    payoffStrategy = 'snowball';
    saveData();
    renderDashboard();
    showToast('Financial information cleared.');
  }

  function closeMobileNavigation() {
    const sidebar = query('.sidebar');
    const mobileMenu = query('.mobile-menu');
    sidebar.classList.remove('mobile-open');
    query('.app-shell').classList.remove('menu-open');
    mobileMenu.setAttribute('aria-expanded', 'false');
    mobileMenu.textContent = '☰';
  }

  function setCurrentPage() {
    const pageNames = {
      overview: 'Overview',
      budget: 'Budget',
      transactions: 'Transactions',
      debt: 'Debt Tracker',
      savings: 'Savings Goals'
    };
    const currentPage = pageNames[document.body.dataset.page] ? document.body.dataset.page : 'overview';
    const pageName = pageNames[currentPage];

    document.body.dataset.page = currentPage;
    document.title = `BudgetWise | ${pageName}`;
    query('#page-breadcrumb').textContent = pageName;
    query('#transactions-title').textContent = currentPage === 'transactions'
      ? 'Transactions'
      : 'Recent transactions';
    queryAll('[data-page-link]').forEach((link) => {
      const isCurrentPage = link.dataset.pageLink === currentPage;
      link.classList.toggle('active', isCurrentPage);
      if (isCurrentPage) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  // Close/cancel controls only dismiss their dialog; they never submit its form.
  function closeDialogFromButton(event) {
    const dialog = event.currentTarget.closest('dialog');
    if (dialog?.open) dialog.close('cancel');
  }

  function registerEventHandlers() {
    if (document.body.dataset.page === 'savings') {
      queryAll('#goal-dialog [data-dialog-close], #profile-dialog [data-dialog-close]').forEach((button) => {
        button.addEventListener('click', closeDialogFromButton);
      });
      query('#add-goal').addEventListener('click', () => openGoalDialog());
      query('#empty-goal').addEventListener('click', () => query('#add-goal').click());
      query('#goal-form').addEventListener('submit', handleGoalSubmit);
      query('#goals-list').addEventListener('click', handleGoalListClick);
      query('#edit-profile').addEventListener('click', openProfileDialog);
      query('#profile-form').addEventListener('submit', handleProfileSubmit);
      query('#profile-occupation').addEventListener('change', updateOtherOccupationField);
      query('#clear-financial-data').addEventListener('click', clearFinancialData);
      registerNavigationHandlers();
      return;
    }

    queryAll('[data-dialog-close]').forEach((button) => {
      button.addEventListener('click', closeDialogFromButton);
    });

    query('#add-transaction').addEventListener('click', () => openTransactionDialog());
    query('#transactions-add').addEventListener('click', () => openTransactionDialog());
    query('#empty-add').addEventListener('click', () => openTransactionDialog());
    query('#entry-type').addEventListener('change', updateTransactionFields);
    query('#entry-form').addEventListener('submit', handleTransactionSubmit);
    query('#transaction-list').addEventListener('click', handleTransactionListClick);
    query('#view-transactions').addEventListener('click', () => {
      showAllTransactions = !showAllTransactions;
      renderTransactions();
    });
    query('#chart-period').addEventListener('change', renderCashflowChart);

    query('#add-debt').addEventListener('click', () => openDebtDialog());
    query('#debt-form').addEventListener('submit', handleDebtSubmit);
    query('#debt-list').addEventListener('click', handleDebtListClick);
    query('#loan-cards').addEventListener('click', handleDebtListClick);
    query('#loan-add').addEventListener('click', () => openDebtDialog());
    query('#payment-form').addEventListener('submit', handlePaymentSubmit);
    queryAll('.strategy-button').forEach((button) => {
      button.addEventListener('click', () => {
        payoffStrategy = button.dataset.strategy;
        renderDebts();
      });
    });

    query('#add-goal').addEventListener('click', () => openGoalDialog());
    query('#empty-goal').addEventListener('click', () => query('#add-goal').click());
    query('#goal-form').addEventListener('submit', handleGoalSubmit);
    query('#goals-list').addEventListener('click', handleGoalListClick);
    query('#edit-profile').addEventListener('click', openProfileDialog);
    query('#profile-form').addEventListener('submit', handleProfileSubmit);
    query('#profile-occupation').addEventListener('change', updateOtherOccupationField);
    query('#clear-financial-data').addEventListener('click', clearFinancialData);

    query('#refresh-tips').addEventListener('click', () => {
      renderRecommendations();
      showToast('Your guidance is up to date.');
    });

    registerNavigationHandlers();
  }

  function registerNavigationHandlers() {
    const mobileMenu = query('.mobile-menu');
    mobileMenu.addEventListener('click', () => {
      const isOpen = query('.sidebar').classList.toggle('mobile-open');
      query('.app-shell').classList.toggle('menu-open', isOpen);
      mobileMenu.setAttribute('aria-expanded', String(isOpen));
      mobileMenu.textContent = isOpen ? '×' : '☰';
    });

    query('.app-shell').addEventListener('click', (event) => {
      const menuIsOpen = query('.app-shell').classList.contains('menu-open');
      if (event.target === query('.app-shell') && menuIsOpen) closeMobileNavigation();
    });

    queryAll('.nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        queryAll('.nav-link').forEach((navLink) => navLink.classList.remove('active'));
        link.classList.add('active');
        closeMobileNavigation();
      });
    });
  }

  function startApp() {
    setCurrentPage();
    query('#today-label').textContent = today.toLocaleDateString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric'
    });
    if (document.body.dataset.page !== 'savings') populateExpenseCategories();
    registerEventHandlers();
    renderDashboard();
  }

  startApp();
})();

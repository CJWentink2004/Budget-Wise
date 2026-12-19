/* Shared finance formulas for dashboard totals and planning estimates. */
(function (global) {
  'use strict';

  const frequencyToMonthly = {
    weekly: 52 / 12,
    biweekly: 26 / 12,
    semimonthly: 2,
    monthly: 1
  };

  const money = (value) => new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(value) || 0);

  const preciseMoney = (value) => new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2
  }).format(Number(value) || 0);

  // Convert recurring pay to an average month so different schedules compare fairly.
  function monthlyIncome(items) {
    return items
      .filter((item) => item.type === 'income')
      .reduce((total, item) => {
        const multiplier = frequencyToMonthly[item.frequency] || 1;
        return total + Number(item.amount || 0) * multiplier;
      }, 0);
  }

  function monthlyExpenses(items) {
    return items
      .filter((item) => item.type === 'expense')
      .reduce((total, item) => total + Number(item.amount || 0), 0);
  }

  function totalDebt(debts) {
    return debts.reduce((total, debt) => total + Number(debt.balance || 0), 0);
  }

  // The required payment is the planned monthly obligation; never add recorded
  // payment history to budget expenses a second time.
  function monthlyDebtPayments(loans) {
    return loans.reduce((total, loan) => total + (Number(loan.balance) > 0
      ? Math.max(Number(loan.requiredPayment) || 0, Number(loan.minimum) || 0)
      : 0), 0);
  }

  // Estimate payoff with a fixed monthly payment and monthly compounding.
  function payoffMonths(loan) {
    let balance = Number(loan.balance) || 0;
    const payment = Math.max(Number(loan.requiredPayment) || 0, Number(loan.minimum) || 0);
    const monthlyRate = (Number(loan.rate) || 0) / 1200;
    if (balance <= 0) return 0;
    if (payment <= 0 || (monthlyRate > 0 && payment <= balance * monthlyRate)) return null;
    for (let months = 1; months <= 1200; months += 1) {
      balance = balance * (1 + monthlyRate) - payment;
      if (balance <= 0) return months;
    }
    return null;
  }

  function totalSavings(goals) {
    return goals.reduce((total, goal) => total + Number(goal.current || 0), 0);
  }

  // Divide the remaining target amount over the whole months before its due date.
  function goalMonthlyNeed(goal, today = new Date()) {
    const remaining = Math.max(0, Number(goal.target || 0) - Number(goal.current || 0));
    const deadline = new Date(`${goal.date}T12:00:00`);
    const millisecondsPerMonth = 1000 * 60 * 60 * 24 * 30.4375;
    const monthsRemaining = Math.max(1, Math.ceil((deadline - today) / millisecondsPerMonth));

    return remaining / monthsRemaining;
  }

  // Snowball starts at the smallest balance; avalanche starts at the highest APR.
  function payoffOrder(debts, strategy) {
    return [...debts].sort((first, second) => {
      if (strategy === 'avalanche') {
        return Number(second.rate) - Number(first.rate);
      }
      return Number(first.balance) - Number(second.balance);
    });
  }

  global.BudgetCalculations = {
    frequencyToMonthly,
    money,
    preciseMoney,
    monthlyIncome,
    monthlyExpenses,
    totalDebt,
    monthlyDebtPayments,
    payoffMonths,
    totalSavings,
    goalMonthlyNeed,
    payoffOrder
  };
})(window);

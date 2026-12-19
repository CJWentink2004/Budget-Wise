/*
 * Deterministic educational recommendations for the college demo.
 * This rules engine is not a live AI model and makes no external requests.
 */
(function (global) {
  'use strict';

  const calculations = global.BudgetCalculations;

  function currentMonthExpenses(transactions, now = new Date()) {
    const currentMonthKey = `${now.getFullYear()}-${now.getMonth()}`;
    const expenses = transactions.filter((transaction) => {
      const date = new Date(`${transaction.date}T12:00:00`);
      const transactionMonthKey = `${date.getFullYear()}-${date.getMonth()}`;
      return transaction.type === 'expense' && transactionMonthKey === currentMonthKey;
    });

    return calculations.monthlyExpenses(expenses);
  }

  function currentMonthDebtExpenses(loans = [], payments = [], now = new Date()) {
    const monthKey = `${now.getFullYear()}-${now.getMonth()}`;
    return loans.reduce((total, loan) => {
      const start = loan.startDate ? new Date(`${loan.startDate}T12:00:00`) : null;
      const active = !start || start.getFullYear() < now.getFullYear() ||
        (start.getFullYear() === now.getFullYear() && start.getMonth() <= now.getMonth());
      const scheduled = active && Number(loan.balance) > 0
        ? Math.max(Number(loan.requiredPayment) || 0, Number(loan.minimum) || 0)
        : 0;
      const recorded = payments.filter((payment) => {
        const date = new Date(`${payment.date}T12:00:00`);
        return payment.loanId === loan.id && `${date.getFullYear()}-${date.getMonth()}` === monthKey;
      }).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      return total + Math.max(scheduled, recorded);
    }, 0);
  }

  function guidanceForOccupation(occupation) {
    const guidanceByOccupation = {
      Student: 'As a student, plan for tuition, textbooks, housing, and transportation while working within limited income.',
      'Working Professional': 'Review recurring expenses, build emergency and retirement savings, and stay on top of debt payments.',
      'Part-Time Employee': 'Plan spending around each paycheck because part-time income can vary, and keep building an emergency fund.',
      'Self-Employed': 'Plan for income fluctuations, set aside money for taxes, and separate business costs from personal expenses.',
      'Unemployed / Looking for Work': 'Prioritize essential expenses, preserve savings where possible, and plan around the funds currently available.',
      Retired: 'Plan fixed income around healthcare costs and aim to preserve savings for future needs.',
      Other: 'Use a simple monthly plan that covers essentials, debt payments, and a manageable savings target.'
    };

    return guidanceByOccupation[occupation] || guidanceByOccupation.Other;
  }

  function recommendations(data) {
    const income = calculations.monthlyIncome(data.transactions);
    const expenses = currentMonthExpenses(data.transactions) + currentMonthDebtExpenses(data.loans || [], data.loanPayments || []);
    const balance = income - expenses;
    const savings = calculations.totalSavings(data.goals);
    const expenseRatio = income > 0 ? expenses / income : 0;
    const cards = [];

    // Pick one budgeting suggestion based on the user's monthly cash flow.
    if (!income) {
      cards.push({
        icon: '✦',
        title: 'Start with your income.',
        body: 'Add your income sources to see a monthly plan shaped around your real numbers.'
      });
    } else if (balance < 0) {
      cards.push({
        icon: '↗',
        title: 'Your expenses are above income.',
        body: `You are about ${calculations.money(Math.abs(balance))} over this month. Review flexible spending and look for one expense to reduce.`
      });
    } else if (expenseRatio > 0.8) {
      cards.push({
        icon: '◉',
        title: 'Give your budget a little breathing room.',
        body: `About ${Math.round(expenseRatio * 100)}% of income is going to expenses. Try setting a small weekly spending limit.`
      });
    } else {
      cards.push({
        icon: '✧',
        title: 'You have room to build a buffer.',
        body: `After expenses, about ${calculations.money(balance)} remains. Consider moving a manageable portion to savings on payday.`
      });
    }

    // Add life-situation context to the budget card without replacing cash-flow guidance.
    const occupation = data.profile?.occupation || 'Other';
    cards[0].body += ` ${guidanceForOccupation(occupation)}`;

    // Surface the highest APR as an educational avalanche-style priority.
    if ((data.loans || data.debts || []).length) {
      const highestRateDebt = [...(data.loans || data.debts || [])].sort(
        (first, second) => Number(second.rate) - Number(first.rate)
      )[0];

      cards.push({
        icon: '↘',
        title: `Prioritize ${highestRateDebt.name} for interest savings.`,
        body: `At ${Number(highestRateDebt.rate).toFixed(1)}% APR, paying extra toward this debt after minimums may reduce interest over time.`
      });
    } else {
      cards.push({
        icon: '◎',
        title: 'No debts entered yet.',
        body: 'If you have a loan or credit balance, adding it can help you map out a payoff approach.'
      });
    }

    // Use a goal's deadline and remaining target to estimate a monthly contribution.
    if (data.goals.length) {
      const activeGoal = data.goals.find((goal) => Number(goal.target) > Number(goal.current));
      if (activeGoal) {
        cards.push({
          icon: '✳',
          title: `Keep ${activeGoal.name} moving forward.`,
          body: `A contribution of about ${calculations.money(calculations.goalMonthlyNeed(activeGoal))} per month reaches your target by your chosen date.`
        });
      } else {
        cards.push({
          icon: '✳',
          title: 'You reached your savings targets!',
          body: `You have ${calculations.money(savings)} saved across your goals. Celebrate the milestone and set a new one when ready.`
        });
      }
    } else {
      cards.push({
        icon: '✧',
        title: 'Name a goal for your savings.',
        body: 'A specific target and date make it easier to estimate a realistic monthly contribution.'
      });
    }

    return cards.slice(0, 3);
  }

  global.BudgetGuide = { recommendations };
})(window);

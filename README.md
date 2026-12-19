# BudgetWise

BudgetWise is a responsive, browser-based personal finance dashboard for college students and young adults. The project demonstrates budgeting, transaction tracking, savings goals, and loan planning with plain HTML, CSS, and JavaScript.

## Purpose

This college project helps users organize their own financial information and understand monthly income, expenses, debt, and savings progress. It is an educational budgeting aid, not a financial institution or professional financial service.

## Features

- Five linked pages for Overview, Budget, Transactions, Debt Tracker, and Savings Goals.
- Monthly income estimates for weekly, biweekly, semimonthly, and monthly pay.
- Expense, income, loan/debt, and savings goal tracking with editing and deletion.
- Responsive Chart.js cash flow and spending charts, plus a monthly budget status. Charts load from jsDelivr; the rest of the app runs locally in the browser.
- Loan and debt accounts for federal/private student loans, personal loans, autos, mortgages, cards, medical, business, and custom obligations. Track original/current balances, APR, required and minimum payments, due/start dates, term, lender, and notes.
- Monthly budget integration for scheduled loan obligations, including total debt, monthly payments, disposable income, debt-to-income ratio, and income allocation. A recorded payment replaces the scheduled amount for that month (with any remaining planned amount retained), and is never counted again as a separate transaction expense.
- Loan payment history with principal tracking. Interest can be entered from a lender statement or estimated from APR and time between payments; actual and estimated amounts are labeled. Payoff dates are estimates based on a fixed monthly payment and APR, not lender projections.
- Responsive debt breakdown chart, balance progress bars, due-date reminders, and educational snowball and avalanche ordering.
- Savings goals with progress and a monthly contribution estimate to the target date.
- Required fields and minimum-value validation on financial forms, with US dollar formatting.
- Empty states and zero-value charts until you enter your own financial information.
- A deterministic, JavaScript rules-based money guide. It is not a live AI model and does not send financial data to a service.

## Installation and local setup

This is a static site: it has no package installation, build step, backend, API key, or account setup.

1. Clone the repository and enter its folder:

   ```sh
   git clone https://github.com/CJWentink2004/Budget-Wise-git.git
   cd Budget-Wise-git
   ```

2. Open `index.html` directly in a modern browser. If your browser restricts local files, run a local static server from the project folder (for example, `python -m http.server 8000`) and open `http://localhost:8000`.

Financial entries and profile settings are stored in that browser's `localStorage`; they are not uploaded to the repository or a server. A new browser profile starts empty. Use **Clear financial data** in the footer to remove financial entries after confirming; profile settings are retained.

## GitHub Pages deployment

To publish the static site, open the repository's **Settings → Pages**, choose **Deploy from a branch**, select the `main` branch and `/ (root)` folder, and save. GitHub Pages will provide the published URL. For this repository, the expected project-site address is:

<https://cjwentink2004.github.io/Budget-Wise-git/>

The URL becomes available after Pages deployment finishes. All local HTML, CSS, and JavaScript paths are relative so the app works from the project-site subpath.

## Technologies

- HTML for the dashboard and forms.
- CSS for layout, responsive behavior, and visual styling.
- Vanilla JavaScript for state, validation, calculations, and interactions.
- Chart.js from jsDelivr for the dashboard and debt breakdown charts.
- Browser `localStorage` for saving profile and financial entries on the current device.

## Project structure

```text
index.html
budget.html
transactions.html
debt.html
savings.html
css/style.css
js/app.js
js/calculations.js
js/ai.js
prompts/                 Recommendation design notes
assets/                  Reserved for project assets
```

The Markdown files in `prompts/` document the assistant's intended analysis and response style. The app's JavaScript recommendation rules are implemented in `js/ai.js`.

## Notes

This project is an educational budgeting aid. It does not connect to financial institutions, verify entries, or provide professional financial advice. All entered information stays in browser local storage unless the user clears it.

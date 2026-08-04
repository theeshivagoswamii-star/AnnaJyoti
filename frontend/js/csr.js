document.addEventListener('DOMContentLoaded', () => {
  const budgetInput = document.getElementById('budget-input');
  const resultDiv = document.getElementById('impact-result');

  function calculateImpact(amount) {
    const families = Math.round(amount / 100);
    return `₹${Number(amount).toLocaleString()} feeds ${families} families`;
  }

  budgetInput.addEventListener('input', () => {
    const val = parseFloat(budgetInput.value) || 0;
    resultDiv.textContent = calculateImpact(val);
  });
  resultDiv.textContent = calculateImpact(10000);

  document.getElementById('csr-form').addEventListener('submit', (e) => {
    e.preventDefault();
    console.log('CSR Inquiry:', Object.fromEntries(new FormData(e.target)));
    document.getElementById('form-success').style.display = 'block';
    e.target.reset();
    setTimeout(() => document.getElementById('form-success').style.display = 'none', 5000);
  });
});

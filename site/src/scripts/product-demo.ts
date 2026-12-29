document.querySelectorAll<HTMLElement>("[data-product-demo]").forEach((root) => {
  const filters = root.querySelector<HTMLElement>(".filters")!;
  const buttons = filters.querySelectorAll("button");
  const total = root.querySelector<HTMLElement>("[data-total]")!;
  const rows = root.querySelectorAll<HTMLTableRowElement>("[data-status]");
  const views = root.querySelectorAll<HTMLElement>("[data-view]");

  buttons.forEach((button, index) => {
    button.addEventListener("click", () => {
      buttons.forEach((other) => other.setAttribute("aria-pressed", String(button === other)));
      rows.forEach((row) => {
        row.hidden = index === 1 && row.dataset.status !== "Review";
      });
      views.forEach((view) => {
        view.hidden = Number(view.dataset.view) !== index;
      });
      total.textContent = button.dataset.count!;
    });
  });
  filters.hidden = false;
});

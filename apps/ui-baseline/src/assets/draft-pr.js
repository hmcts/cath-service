// A "Select all" button above the differences of a list type's "Draft a pull request" form
// (src/views/list-type-fix.njk), which reads "Deselect all" while every one is ticked. The ticks
// work without it, so it is only added when this runs.
(() => {
  const form = document.querySelector("#draft-pr form");
  const boxes = form ? [...form.querySelectorAll('input[name="findings"]')] : [];
  if (boxes.length < 2) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "govuk-button govuk-button--secondary govuk-!-margin-bottom-4";
  const allTicked = () => boxes.every((box) => box.checked);
  const label = () => {
    button.textContent = allTicked() ? "Deselect all" : "Select all";
  };
  button.addEventListener("click", () => {
    const tick = !allTicked();
    for (const box of boxes) box.checked = tick;
    label();
  });
  for (const box of boxes) box.addEventListener("change", label);
  label();
  form.querySelector("table").before(button);
})();

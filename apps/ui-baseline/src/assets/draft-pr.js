// A "Select all" tick in the Fix column's heading of a list type's "Draft a pull request" form
// (src/views/list-type-fix.njk), lined up with the differences' own ticks: ticked while every one is,
// part-ticked while some are. The ticks work without it, so it is only added when this runs.
(() => {
  const form = document.querySelector("#draft-pr form");
  const heading = form?.querySelector("th[data-select-all]");
  const boxes = form ? [...form.querySelectorAll('input[name="findings"]')] : [];
  if (!heading || boxes.length < 2) return;
  heading.innerHTML = `<div class="govuk-checkboxes govuk-checkboxes--small">
    <div class="govuk-checkboxes__item">
      <input class="govuk-checkboxes__input" id="findings-all" type="checkbox">
      <label class="govuk-label govuk-checkboxes__label" for="findings-all">Select all<span class="govuk-visually-hidden"> differences to fix</span></label>
    </div>
  </div>`;
  heading.style.whiteSpace = "nowrap";
  const all = heading.querySelector("input");
  const show = () => {
    const ticked = boxes.filter((box) => box.checked).length;
    all.checked = ticked === boxes.length;
    all.indeterminate = ticked > 0 && ticked < boxes.length;
  };
  all.addEventListener("change", () => {
    for (const box of boxes) box.checked = all.checked;
    show();
  });
  for (const box of boxes) box.addEventListener("change", show);
  show();
})();

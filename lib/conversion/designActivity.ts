let designing = false;
let designedThisVisit = false;

export function setDesigning(active: boolean) {
  designing = active;
  if (active) designedThisVisit = true;
}

export function isDesigning() {
  return designing;
}

export function hasDesignedThisVisit() {
  return designedThisVisit;
}

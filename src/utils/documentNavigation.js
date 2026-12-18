/** Capture the exact screen and its filters before opening a document. */
export function documentReturnState(location, filters) {
  return {
    returnTo: `${location.pathname}${location.search}${location.hash}`,
    returnState: filters ? { ...location.state, accountingFilters: filters } : location.state,
  };
}

/** Return to the captured in-app destination, or use the register for a deep link. */
export function returnFromDocument(navigate, location, fallback) {
  const origin = location.state?.returnTo;
  if (typeof origin === 'string' && /^\/(?!\/)/.test(origin) && !origin.includes('\\')) {
    navigate(origin, { replace: true, state: location.state.returnState });
    return;
  }
  if (window.history.state?.idx > 0) {
    navigate(-1);
    return;
  }
  navigate(fallback, { replace: true });
}

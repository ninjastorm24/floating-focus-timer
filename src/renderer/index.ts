interface Window {
  timer: {
    getDefaultFocusSeconds(): Promise<number>;
  };
}

const duration = document.querySelector('#focus-duration');

if (duration) {
  window.timer.getDefaultFocusSeconds().then(
    (seconds) => { duration.textContent = `Default focus session: ${seconds / 60} minutes`; },
    () => { duration.textContent = 'Could not load the default focus duration.'; },
  );
}

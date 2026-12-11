const constellation = document.querySelector('.constellation');
const motionButton = document.querySelector('#gatewayMotion');
if (constellation && motionButton) {
  motionButton.addEventListener('click', () => {
    const paused = constellation.classList.toggle('motion-paused');
    motionButton.setAttribute('aria-pressed', String(paused));
    motionButton.textContent = paused ? 'Resume motion' : 'Pause motion';
  });
}

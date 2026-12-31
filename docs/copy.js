for (const button of document.querySelectorAll('[data-copied]')) {
  const label = button.textContent
  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(button.previousElementSibling.textContent)
    button.textContent = button.dataset.copied
    setTimeout(() => (button.textContent = label), 1600)
  })
}

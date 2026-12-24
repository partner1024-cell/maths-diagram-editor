// Relative paths, so the built site works at any address –
// e.g. https://yourname.github.io/your-repo/ on GitHub Pages – whatever the repository is called.
export default {
  base: './',
  // MathJax (the LaTeX renderer) makes the main file large; that's expected.
  build: { chunkSizeWarningLimit: 3000 },
};

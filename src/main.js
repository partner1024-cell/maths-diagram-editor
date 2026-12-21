import './styles.css';
import { createDiagramEditor } from './editor.js';

// Mount the editor. In a larger app you would call createDiagramEditor(yourElement, { initial: savedJson })
// and use editor.getTikz() / editor.getJSON() when the teacher saves their question.
const editor = createDiagramEditor(document.getElementById('app'));
window.diagramEditor = editor; // handy for debugging in the browser console

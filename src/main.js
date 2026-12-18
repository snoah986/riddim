import '@fontsource-variable/inter/opsz.css';
import './styles/tokens.css';
import './styles/global.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { installImageFallback } from './lib/imageFallback.js';

installImageFallback();

export default mount(App, { target: document.getElementById('app') });

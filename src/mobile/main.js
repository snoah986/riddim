// Phone entry point (mobile.html). Built into one self-contained file at
// backend/static/mobile.html by `npm run build:mobile`.
import './fonts.css';
import '../styles/tokens.css';
import '../styles/global.css';
import './mobile.css';
import { mount } from 'svelte';
import MobileApp from './MobileApp.svelte';

export default mount(MobileApp, { target: document.getElementById('app') });

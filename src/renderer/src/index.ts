import { config } from '@fortawesome/fontawesome-svg-core'
import { mount } from 'svelte'
import App from './App.svelte'
import '@fortawesome/fontawesome-svg-core/styles.css'
import './index.css'

config.autoAddCss = false

const app = mount(App, { target: document.getElementById('app')! })

export default app

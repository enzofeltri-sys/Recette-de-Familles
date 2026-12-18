import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' : le site fonctionne aussi bien sur https://<compte>.github.io/<depot>/ qu'à la racine d'un domaine.
export default defineConfig({ base: './', plugins: [react()] })

// Keep the language index in the same on-demand chunk as Prettier. Other JS
// adapters don't need it. Node reads metadata directly from the installed plugins.
export { format } from 'prettier/standalone'
export const formats = typeof __TRYGIT_FORMATS__ === 'undefined' ? undefined : __TRYGIT_FORMATS__

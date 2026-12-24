// The build for a web page that lies in some folder of a host such as GitHub Pages: relative addresses, no test page, few files.
//   npm run build:web
import base from './vite.config.js';
export default { ...base, base: './', build: { ...base.build, rolldownOptions: { input: ['index.html'], output: { codeSplitting: { groups: [
  { name: 'three', test: /node_modules/ },
  { name: 'models', test: /src\/(assets|details)\// },
  { name: 'island', test: /src\/(world|game|audio|demo)\/|data\// },
] } } } } };

import { defineConfig } from "cypress";

export default defineConfig({
  projectId: 'f9gfw1',
  component: {
    devServer: {
      framework: "angular",
      bundler: "webpack",
    },
    specPattern: "**/*.cy.ts",
  },
});

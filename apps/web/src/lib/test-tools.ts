/** Whether this copy is for trying things out: the dev page, or a build made with `VITE_TEST_TOOLS=1`. */
export const TEST_TOOLS: boolean = import.meta.env.DEV || import.meta.env.VITE_TEST_TOOLS === '1';

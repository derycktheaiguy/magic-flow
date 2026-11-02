import "dotenv/config";

// Tests run against a throwaway database next to the dev one, using the same
// two roles the app uses: the owner for setup and the app role for queries.
export const TEST_DB = "magicflow_test";
const swapDb = (url: string) => {
  const u = new URL(url);
  u.pathname = `/${TEST_DB}`;
  return u.toString();
};
export const adminUrl = swapDb(process.env.DATABASE_ADMIN_URL!);
export const appUrl = swapDb(process.env.DATABASE_URL!);
export const maintenanceUrl = process.env.DATABASE_ADMIN_URL!;

import { afterEach, expect, it } from "vitest";
import { DEFAULT_ACCOUNTS_URL, getAccountsOrigin } from "./endpoints";

const originalAuthUrl = process.env.MOODM_AUTH_URL;
const originalAccountsUrl = process.env.VITE_ACCOUNTS_URL;

afterEach(() => {
  if (originalAuthUrl === undefined) delete process.env.MOODM_AUTH_URL;
  else process.env.MOODM_AUTH_URL = originalAuthUrl;
  if (originalAccountsUrl === undefined) delete process.env.VITE_ACCOUNTS_URL;
  else process.env.VITE_ACCOUNTS_URL = originalAccountsUrl;
});

it("routes legacy auth.moodm.app configuration to the reachable accounts worker", () => {
  process.env.MOODM_AUTH_URL = "https://auth.moodm.app";
  expect(getAccountsOrigin()).toBe(DEFAULT_ACCOUNTS_URL);
});

it("keeps a working local development override", () => {
  process.env.MOODM_AUTH_URL = "http://localhost:8787";
  expect(getAccountsOrigin()).toBe("http://localhost:8787");
});

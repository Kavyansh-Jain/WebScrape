import { describe, expect, it } from "vitest";
import { extractPhoneLoose } from "../domExtract.js";
describe("extractPhoneLoose", () => {
    it("extracts common US formats", () => {
        expect(extractPhoneLoose("Call us at (415) 555-2671 for info")).toBe("(415) 555-2671");
        expect(extractPhoneLoose("415-555-2671")).toBe("415-555-2671");
    });
    it("extracts international formats", () => {
        expect(extractPhoneLoose("Phone: +91 98765 43210")).toBe("+91 98765 43210");
        expect(extractPhoneLoose("Tel: +44 20 7946 0958")).toBe("+44 20 7946 0958");
    });
    it("returns undefined if no phone is present", () => {
        expect(extractPhoneLoose("No phone here")).toBeUndefined();
    });
});

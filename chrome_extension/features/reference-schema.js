export const TEMPLATE_ALIAS_LIMIT = 12;
export const TEMPLATE_DESCRIPTION_LIMIT = 250;

// Order matches the original Personal Profile.
export const CANONICAL_FIELDS = Object.freeze([
  ["full_name", "Full Name", "name", ["Name", "Customer Name", "Applicant Name"], "Complete personal name as recorded."],
  ["first_name", "First Name", "name", ["Given Name", "Forename"]],
  ["middle_name", "Middle Name", "name", ["Additional Name"]],
  ["last_name", "Last Name", "name", ["Surname", "Family Name"]],
  ["phone_number", "Phone Number", "tel", ["Mobile", "Mobile Number", "Contact Number", "Telephone", "Tel", "Phone"]],
  ["alternate_phone", "Alternate Phone", "tel", ["Secondary Phone", "Alternative Phone", "Alternate Contact Number"], "Contact number used as an alternative to the primary number."],
  ["email_address", "Email Address", "email", ["Email"]],
  ["date_of_birth", "Date of Birth", "date", ["DOB", "Birth Date", "Bday"]],
  ["address_line_1", "Address Line 1", "address", ["Street Address"]],
  ["address_line_2", "Address Line 2", "address", ["Apartment", "Suite"]],
  ["city", "City", "locality", ["Town", "Address Level2"]],
  ["district", "District", "locality", ["Administrative District"]],
  ["state", "State", "region", ["Province", "Address Level1"]],
  ["postal_code", "PIN / ZIP Code", "postal-code", ["Postal Code", "ZIP Code", "PIN Code", "Postcode"], "Postal delivery code for an address."],
  ["country", "Country", "country", ["Country Name"]]
].map(([key, name, type, aliases, description = ""]) =>
  Object.freeze({ key, name, type, aliases: Object.freeze(aliases), description })));

const builtIns = new Map(CANONICAL_FIELDS.map(field => [field.key, field]));
export const builtInField = key => builtIns.get(key);
export const isCustomKey = key => typeof key === "string"
  && /^custom:[\p{L}\p{N}]+(?:_[\p{L}\p{N}]+)*$/u.test(key) && key.length <= 80;

export function makeCustomKey(name, fields) {
  const stem = name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_/u, "").slice(0, 60).replace(/[\uD800-\uDBFF]$/u, "").replace(/_$/u, "") || "field";
  const keys = new Set(fields.map(field => field.key));
  let key = "custom:" + stem;
  for (let suffix = 2; keys.has(key); suffix++) key = "custom:" + stem + "_" + suffix;
  return key;
}

const labelKey = label => label.trim().replace(/\s+/g, " ").toLowerCase();
const aliasKey = label => label.replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").replace(/([a-z\d])([A-Z])/g, "$1 $2")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^(address line)([12])$/, "$1 $2");

export function canonicalFieldFor(field, fields) {
  if (field.key) return builtInField(field.key);
  // Older records did not distinguish built-in fields from user-created labels.
  // Infer only from an exact default label, with no competing field in this profile.
  const name = labelKey(field.legacyName ?? field.name);
  const definition = CANONICAL_FIELDS.find(item => labelKey(item.name) === name);
  if (!definition) return undefined;
  const terms = [definition.name, ...definition.aliases].map(aliasKey);
  return fields.some(other => other !== field && (other.key === definition.key
    || (!other.key && terms.includes(aliasKey(other.legacyName ?? other.name))))) ? undefined : definition;
}

export function templateDefaults(personal) {
  return CANONICAL_FIELDS.map(({ key, name, aliases, description }) => ({
    key, name, aliases: [...aliases], description,
    enabled: personal && key !== "alternate_phone" && key !== "district"
  }));
}

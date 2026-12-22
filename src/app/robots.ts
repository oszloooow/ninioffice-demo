import type { MetadataRoute } from "next";

/** Demo tidak boleh diindeks mesin pencari. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}

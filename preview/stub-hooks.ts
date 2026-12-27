// Preview stubs: the real page, real data, no Supabase session needed.
import { useQuery } from "@tanstack/react-query";
import data from "./data.json";

interface Site {
  id: string;
  name: string;
}

const sites = data.sites as Site[];

export function useSites() {
  return useQuery({
    queryKey: ["sites-preview"],
    queryFn: async () => sites,
    staleTime: Infinity,
  });
}

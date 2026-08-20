import { useQuery } from "@tanstack/react-query";
import { getCampaigns, getCampaign, getMyCampaigns, getMyProfile } from "@/lib/campaigns.functions";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/use-auth";

export type BadgeFilter = "all" | "poc" | "community";

export function useCampaigns(badge: BadgeFilter = "all") {
  const fetchCampaigns = useServerFn(getCampaigns);
  return useQuery({
    queryKey: ["campaigns", badge],
    queryFn: () => fetchCampaigns({ data: { badge } }),
  });
}


export function useCampaign(id: string) {
  const fetchCampaign = useServerFn(getCampaign);
  return useQuery({
    queryKey: ["campaign", id],
    queryFn: () => fetchCampaign({ data: { id } }),
    enabled: !!id,
  });
}

export function useMyCampaigns() {
  const fetchMyCampaigns = useServerFn(getMyCampaigns);
  return useQuery({
    queryKey: ["my-campaigns"],
    queryFn: () => fetchMyCampaigns(),
  });
}

export function useMyProfile() {
  const { isAuthenticated } = useAuth();
  const fetchMyProfile = useServerFn(getMyProfile);
  return useQuery({
    queryKey: ["my-profile"],
    queryFn: () => fetchMyProfile(),
    enabled: isAuthenticated,
  });
}

export function flatMapHearings<THearing, TResult>(
  courtLists: readonly CourtListWithHearings<THearing>[] | undefined,
  mapHearing: (hearing: THearing) => TResult[]
): TResult[] {
  return (courtLists ?? []).flatMap((courtList) =>
    (courtList.courtHouse.courtRoom ?? []).flatMap((courtRoom) =>
      (courtRoom.session ?? []).flatMap((session) => (session.sittings ?? []).flatMap((sitting) => (sitting.hearing ?? []).flatMap(mapHearing)))
    )
  );
}

interface CourtListWithHearings<THearing> {
  courtHouse: {
    courtRoom?: readonly {
      session?: readonly {
        sittings?: readonly {
          hearing?: readonly THearing[];
        }[];
      }[];
    }[];
  };
}

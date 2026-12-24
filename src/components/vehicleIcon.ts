/**
 * One icon per vehicle class, for every screen that draws one.
 *
 * There were three copies of this: the profile's, the class-change screen's
 * and `vehicle/edit`'s — and the third **disagreed**. It drew a motorcycle as
 * `"speedometer"` while the other two drew `"bicycle-outline"`, so the same
 * rider on the same motorcycle was a speedometer on one screen and a bicycle
 * on the next two. Two of the copies carried a comment promising they matched.
 *
 * Ionicons has no motorcycle glyph, which is why a motorcycle is the outline
 * bicycle and a bicycle is the solid one. That is a deliberate pair, not a
 * placeholder — do not "fix" one of them in isolation.
 *
 * The argument is a **served** `vehicle_type`, so an unknown class must land
 * somewhere rather than render nothing. It falls back to the motorcycle,
 * which is most of the fleet.
 */
import type { Ionicons } from "@expo/vector-icons";

export type VehicleIconName = React.ComponentProps<typeof Ionicons>["name"];

const CLASS_ICON: Record<string, VehicleIconName> = {
  bicycle: "bicycle",
  motorcycle: "bicycle-outline",
  car: "car-sport",
};

export function vehicleIcon(type: string): VehicleIconName {
  return CLASS_ICON[type] ?? "bicycle-outline";
}

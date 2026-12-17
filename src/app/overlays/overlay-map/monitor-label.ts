/**
 * The few properties of a monitor that its name is built from. Kept apart from Electron's Display
 * so the naming can be tested without Electron.
 */
export interface MonitorNameSource {
    /** The name Windows reports, such as the model; empty or missing when unknown. */
    label?: string;
}










/**
 * Builds the name shown for a monitor on the Overlays map and in the overlay editor, such as
 * "Monitor 2 (main) · UltraWide 49". The number stays in front, even with a name, because two
 * monitors can report the same name (many report "Generic PnP Monitor") and the number keeps them
 * apart. When Windows reports no name, only the number is shown.
 *
 * @param display The monitor to name.
 * @param index The position of the monitor in the list Nag received, starting at 0.
 * @param isMain Whether this is the main monitor.
 */
export function buildMonitorName( display: MonitorNameSource, index: number, isMain: boolean ): string {
    const reportedName = typeof display?.label === 'string' ? display.label.trim() : '';
    const numberAndMain = `Monitor ${index + 1}${isMain ? ' (main)' : ''}`;

    return reportedName.length > 0 ? `${numberAndMain} \u00b7 ${reportedName}` : numberAndMain;
}










/**
 * Builds the resolution text of a monitor, such as "5120 × 2160 · 125%": the native pixels, with
 * the scaling when it isn't 100%. Windows reports monitor sizes in scaled units, which is what
 * overlay positions use, so the native size is the scaled size times the scale factor. Example:
 * 4096 × 1728 at 1.25 is 5120 × 2160.
 *
 * @param scaledWidth The monitor width in scaled units.
 * @param scaledHeight The monitor height in scaled units.
 * @param scaleFactor The Windows display scaling, 1 for 100%.
 */
export function buildMonitorResolution( scaledWidth: number, scaledHeight: number, scaleFactor: number ): string {
    const width = Math.round( scaledWidth * scaleFactor );
    const height = Math.round( scaledHeight * scaleFactor );
    const scaling = scaleFactor !== 1 ? ` \u00b7 ${Math.round( scaleFactor * 100 )}%` : '';

    return `${width} \u00d7 ${height}${scaling}`;
}

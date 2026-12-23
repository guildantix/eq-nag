export class AutocompleteDialogModel {
    public title: string;
    public message: string | string[];
    public label: string;
    public hint: string;
    public options: string[] = [];
    /** Shows all options while the input is empty. Use it only for short lists. */
    public showAllOptionsWhenEmpty: boolean = false;
}

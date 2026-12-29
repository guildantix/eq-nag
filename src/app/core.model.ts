import { Color, StringUtility } from './utilities';
import * as _ from 'lodash-es';
import { nagId } from './core/nag-id.util';
import { TriggerPackageExportTypes, TriggerPackageProperty } from './core.decorators';
import { describeCount, describeReportCounts, maxReportItems } from '../electron/utilities/share-report';


export const availableFonts = {
    'Roboto': [ 100, 300, 400, 500, 700, 900 ],
    'Red Rose': [ 300, 400, 700 ],
    'Oswald': [ 200, 300, 400, 500, 600, 700 ],
    'Roboto Mono': [ 100, 200, 300, 400, 500, 600, 700 ],
    'Open Sans Condensed': [ 300, 700 ],
    'Ranchers': [ 400 ],
    'Press Start 2P': [ 400 ],
};










/**
 * Looks up the weights of a font family. A plain index into availableFonts 
 * would also match inherited keys such as "constructor", which a trigger file 
 * can contain, and return a function instead of a weight list.
 * 
 * @param fontFamily The font family name, which may be missing or unknown.
 * @returns The weights of the family, or undefined if it is not an available font.
 */
export function getFontWeights( fontFamily: string | null | undefined ): number[] | undefined {
    if ( fontFamily === null || fontFamily === undefined ) {
        return undefined;
    }

    if ( Object.prototype.hasOwnProperty.call( availableFonts, fontFamily ) ) {
        return availableFonts[ fontFamily ];
    }

    return undefined;
}


export const ErrorCodes = {
    EqFolderNotFound: {
        code: 'EQDIRNULL',
        message: 'Could not locate your EverQuest folder.',
    }
};

export enum LogTypes {
    
    info = 0,
    error = 1,
    success = 2,
    warning = 3,
    debug = 4,

}

export enum SettingsKeys {
    
    logMaintenanceRules = 'logMaintenanceRules',
    allowPrerelease = 'allowPrerelease',
    voiceIndex = 'voiceIndex',
    enableCheckWindowPosition = 'enableCheckWindowPosition',
    hideOverlaysWhenUnfocused = 'hideOverlaysWhenUnfocused',
    keepOverlaysVisibleProgramNames = 'keepOverlaysVisibleProgramNames',
    sharedTriggerPermissions = 'sharedTriggerPermissions',
    speechVolume = 'speechVolume',
    audioVolume = 'audioVolume',
    baseSpeakingRate = 'baseSpeakingRate',
    enableGpuAcceleration = 'enableGpuAcceleration',
    dpsWindowPosition = 'dpsWindowPosition',
    dpsMeterSettings = 'dpsMeterSettings',
    serverTrustedPlayers = 'serverTrustedPlayers',
    serverBlockedPlayers = 'serverBlockedPlayers',
};

export enum ActionTypes {
    
    DisplayText = 0,
    PlayAudio = 1,
    Speak = 2,
    Timer = 3,
    Countdown = 4,
    StoreVariable = 5,
    DotTimer = 6,
    ClearVariable = 7,
    Counter = 8,
    Clipboard = 9,
    BeneficialTimer = 10,
    Features = 11,
    ScreenGlow = 12,
    ClearAll = 13,
    Stopwatch = 14,
    List = 15,
    // 16 was "Display Push Recap". Never reuse it: shared triggers with 16 become Features >
    // Push Recap. The next new action type is 17.

}










/**
 * A feature the Features action can run.
 * The key is stored on the action as featureKey: readable text, never renumbered, because shared
 * triggers carry it. A missing or empty key is Death Recap, which existed before the key did.
 */
export interface TriggerFeature {
    key: string;
    label: string;
    icon: string;
    description: string;
}










/** The features the Features action can run, Death Recap first. */
export const TriggerFeatures: TriggerFeature[] = [
    {
        key: '',
        label: 'Death Recap',
        icon: 'sick',
        description: 'Displays the Death Recap window.',
    },
    {
        key: 'push-recap',
        label: 'Push Recap',
        icon: 'open_with',
        description: 'Displays the Push Recap window for the last boss kill in the log.',
    },
];

export enum QuickShareAuthorListTypes {
    
    Disabled = 0,
    Whitelist = 1,
    Blacklist = 2,

}










/**
 * Maps each action type to the overlay type its primary overlay picker lists,
 * or '' when the action has no overlay.
 * Find Missing Overlays and the overlay reassignment dialog read this map, so
 * every action type needs a key: a missing key returns undefined, not '', and
 * wrongly counts the action as an overlay user.
 * List is '' because it has no overlay picker: it renders in its own window
 * at a static position.
 */
export const actionOverlayMap: Record<number, 'Log' | 'Alert' | 'Timer' | 'FCT' | 'Chart' | ''> = {
    0: 'Alert',
    1: '',
    2: '',
    3: 'Timer',
    4: 'Timer',
    5: '',
    6: 'Timer',
    7: '',
    8: '',
    9: '',
    10: 'Timer',
    11: '',
    12: '',
    13: '',
    14: 'Timer',
    15: '',
};

export function ActionTypeLabels(actionType: ActionTypes): string {
    

    return actionType === ActionTypes.DisplayText ? 'Show text' :
        actionType === ActionTypes.PlayAudio ? 'Play sound' :
        actionType === ActionTypes.Speak ? 'Speak' :
        actionType === ActionTypes.Timer ? 'Timer' :
        actionType === ActionTypes.Countdown ? 'Countdown' :
        actionType === ActionTypes.StoreVariable ? 'Store Variable' :
        actionType === ActionTypes.DotTimer ? 'DoT Timer' :
        actionType === ActionTypes.ClearVariable ? 'Clear Variable' :
        actionType === ActionTypes.Counter ? 'Counter' :
        actionType === ActionTypes.Clipboard ? 'Clipboard' :
        actionType === ActionTypes.BeneficialTimer ? 'Beneficial Timer' :
        actionType === ActionTypes.Features ? 'Features' :
        actionType === ActionTypes.ScreenGlow ? 'Screen Glow' :
        actionType === ActionTypes.ClearAll ? 'Clear All' :
        actionType === ActionTypes.Stopwatch ? 'Stopwatch' :
        actionType === ActionTypes.List ? 'List' :
        'Unset Action';
    
}

export function ActionTypeIcons( actionType: ActionTypes ): string {
    return actionType === ActionTypes.DisplayText ? 'text_format' :
        actionType === ActionTypes.PlayAudio ? 'audiotrack' :
        actionType === ActionTypes.Speak ? 'volume_up' :
        actionType === ActionTypes.Timer ? 'alarm' :
        actionType === ActionTypes.Countdown ? 'watch' :
        actionType === ActionTypes.StoreVariable ? 'sd_storage' :
        actionType === ActionTypes.DotTimer ? 'watch_later' :
        actionType === ActionTypes.ClearVariable ? 'sd_storage' :
        actionType === ActionTypes.Counter ? 'exposure_plus_1' :
        actionType === ActionTypes.Clipboard ? 'content_copy' :
        actionType === ActionTypes.BeneficialTimer ? 'watch_later' :
        actionType === ActionTypes.Features ? 'extension' :
        actionType === ActionTypes.ScreenGlow ? 'brightness_5' :
        actionType === ActionTypes.ClearAll ? 'layers_clear' :
        actionType === ActionTypes.Stopwatch ? 'timer' :
        actionType === ActionTypes.List ? 'format_list_numbered' :
        'block';
}

export enum MediaTypes {
    
    Unknown = 0,
    Image = 1,
    Audio = 2,
    Text = 3,

}

export enum TimerSortTypes {

    None = 0,
    Ascending = 1,
    Descending = 2,

}

export enum CharacterClasses {
    Bard = 'BRD',
    Beastlord = 'BST',
    Berserker = 'BER',
    Cleric = 'CLR',
    Druid = 'DRU',
    Enchanter = 'ENC',
    Magician = 'MAG',
    Monk = 'MNK',
    Necromancer = 'NEC',
    Paladin = 'PAL',
    Ranger = 'RNG',
    Rogue = 'ROG',
    Shadowknight = 'SHD',
    Shaman = 'SHM',
    Warrior = 'WAR',
    Wizard = 'WIZ',
}

export const CharacterClassNames: string[] = [
    'Bard',
    'Beastlord',
    'Berserker',
    'Cleric',
    'Druid',
    'Enchanter',
    'Magician',
    'Monk',
    'Necromancer',
    'Paladin',
    'Ranger',
    'Rogue',
    'Shadowknight',
    'Shaman',
    'Warrior',
    'Wizard',
]

export enum ExternalDataSources {
    Allakhazam = 'ZAM',
    EqSpellResources = 'EQSR',
}

export enum ImportTypes {
    None = 0,
    DotTimer = 1,
    Ability = 2,
    Npc = 3,
    Buff = 4,
    OthersBuff = 5,
}

export enum TimerRestartBehaviors {
    
    StartNewTimer = 0,
    RestartOnDuplicate = 1,
    RestartTimer = 2,
    DoNothing = 3,

}

export class Point {
    constructor(
        public x: number,
        public y: number ) { }
}

export class Rectangle {
    constructor(
        public x: number,
        public y: number,
        public width: number,
        public height: number ) { }
}

export class TriggerFolder {
    public folderId: string;
    public name: string;
    public expanded: boolean = false;
    public active: boolean = true;
    public comments: string;
    public children: TriggerFolder[] = [];
    public folderConditions: TriggerCondition[] = [];

    /**
     * Returns the specified trigger folder in the given hierarchy.
     * 
     * @param folderId The id of the desired folder.
     * @param search The list of folders to query.
     * @returns 
     */
    public static findFolderById( folderId: string, search: TriggerFolder[] ): TriggerFolder {
        // TODO: Update all find folder by id methods to use this method.
        
        for ( let i = 0; i < search?.length; i++ ) {
            let folder = search[ i ].folderId === folderId ? search[ i ] : this.findFolderById( folderId, search[ i ].children );
    
            if ( folder ) {
                return folder;
            }
        }
    
    }

    /**
     * Returns the direct ancestry of the specified folder.
     * 
     * @comments This method will strip all siblings from the hierarchy, 
     *           returning only the direct ancestors of the specified folder.
     * 
     * @param folderId The desired folder id.
     * @param rootFolders The root list of folders.
     */
    public static getFolderAncestry( folderId: string, rootFolders: TriggerFolder[] ): TriggerFolder[] {
        let flat: string[] = [ folderId ];
        let ancestryMap: Record<string, string> = this.getFolderAncestryMap( rootFolders );

        // Traverse up the ancestry, stopping at the parent root folder id.
        let t: string = ancestryMap[ folderId ];
        while ( t != null ) {
            flat.push( t );
            t = ancestryMap[ t ];
        }

        let output: TriggerFolder[] = [];
        let generation: TriggerFolder[] = rootFolders;
        let outputGeneration = output;

        for ( let i = flat.length - 1; i >= 0; i-- ) {

            let folder = generation.find( f => f.folderId === flat[ i ] );
            let ancestor = new TriggerFolder();

            ancestor.folderId = folder.folderId;
            ancestor.name = folder.name;
            ancestor.expanded = folder.expanded;
            ancestor.active = folder.active;
            ancestor.comments = folder.comments;
            ancestor.children = [];

            outputGeneration.push( ancestor );

            // Setup the next generation.
            outputGeneration = ancestor.children;
            generation = folder.children;

        }

        return output;
    }

    /**
     * Builds a flat ancestry map to quickly lookup the parent folder id of any 
     * folder in the given folder hierarchy.
     * 
     * @param folders The folder hierarchy.
     * @returns Returns the ancestry map.
     */
    public static getFolderAncestryMap( folders: TriggerFolder[] ): Record<string, string> {
        // TODO: Ancestry map gen should be using this method.
        let ancestryMap: Record<string, string> = {};

        for ( let i = 0; i < folders.length; i++ ) {
            ancestryMap[ folders[ i ].folderId ] = null;

            if ( folders[ i ].children?.length > 0 ) {
                this._recursiveBuildAncestryMap( ancestryMap, folders[ i ].children, folders[ i ].folderId );
            }
        }

        return ancestryMap;
    }

    /**
     * The recursive function that generates the ancestry map.
     * 
     * @param ancestryMap The current ancestry map, which will be modified by reference.
     * @param children The children of the current parent folder.
     * @param parentId The id of the parent folder.
     */
    private static _recursiveBuildAncestryMap( ancestryMap: Record<string, string>, children: TriggerFolder[], parentId: string ) {

        for ( let i = 0; i < children.length; i++ ) {
            ancestryMap[ children[ i ].folderId ] = parentId;
            
            if ( children[ i ].children?.length > 0 ) {
                this._recursiveBuildAncestryMap( ancestryMap, children[ i ].children, children[ i ].folderId );
            }
        }

    }
}

export class CharacterClassLevel {
    public class: string;
    public level: number;
}

export class SelectableClassLevel extends CharacterClassLevel {
    public selected: boolean;
}

export class BasicError {
    
    public errorCode: string;
    public message: string;

}

export class TriggerHotkey {
    public hotkeyId: string;
    public name: string;
    public description: string;
    public lines: string[] = [];
    public simpleCommand: boolean = false;
    public quickAction: boolean = false;
}

export class TriggerModel {
    
    public triggerId: string = null;
    public folderId: string = null;
    public packageId: string = null;
    public name: string = '';
    public capturePhrases: CapturePhrase[] = [];
    public comments: string = '';
    public actions: TriggerAction[] = [];
    public captureMethod: string = 'Any match';
    public conditions: TriggerCondition[] = [];
    public classLevels: CharacterClassLevel[] = [];
    public predefined: boolean = false;
    public onlyExecuteInDev: boolean = false;
    public allakhazamUrl: string = null;
    public externalSource: ExternalDataSources | undefined = undefined;
    public importIdentifier: string = null;
    public importType: ImportTypes;
    public useCooldown: boolean = false;
    public cooldownDuration: number = 0;
    public enabled: boolean = true;
    public sequentialRestartBehavior: string = 'none';
    public hotkeys: TriggerHotkey[] = [];
    
    /**
     * Duplicates the given trigger with the given name.
     * 
     * @returns Returns a new trigger with the same properties as the given trigger, but with a new name and new ids.
     * 
     * @param trigger The trigger to duplicate.
     * @param newName The new name for the trigger.
     */
    public static duplicateTrigger( trigger: TriggerModel, newName: string ): TriggerModel {
        
        let newTrigger = _.cloneDeep( trigger );
        newTrigger.name = newName;

        // Generate new ids.
        newTrigger.triggerId = nagId();
        newTrigger.actions.forEach( action => TriggerAction.resetActionIds( action ) );
        newTrigger.conditions?.forEach( condition => condition.conditionId = nagId() );
        newTrigger.packageId = undefined;

        let phraseIdMap: Record<string, string> = {};

        // Generate new phrase ids, and update the map.
        newTrigger.capturePhrases?.forEach( phrase => {
            let newId = nagId();
            phraseIdMap[ phrase.phraseId ] = newId;
            phrase.phraseId = newId;
        } );

        newTrigger.actions.forEach( action => {
            // Update the action trigger phrase ids to the new ones.
            for ( let i = 0; i < action.phrases.length; i++ ) {
                action.phrases[ i ] = phraseIdMap[ action.phrases[ i ] ];
            }
        } );

        return newTrigger;
    }

}

export enum TriggerConditionTypes {
    
    VariableValue = 1,
    NamedGroupValue = 2,
    CounterValue = 3,

}

export enum OperatorTypes {
    
    IsNull =                0,
    Equals =                1 << 0,
    DoesNotEqual =          1 << 1,
    LessThan =              1 << 2,
    GreaterThan =           1 << 3,
    Contains =              1 << 4,
    DoesNotContain =        1 << 5,

}

export class TriggerConditionProperties {

    public conditionType: TriggerConditionTypes = TriggerConditionTypes.VariableValue;
    public operatorType: OperatorTypes;
    public variableName: string;
    public variableValue: string;

}

export class TriggerCondition extends TriggerConditionProperties {
    
    public conditionId: string = null;

}

export class PhraseProperties {

    public phrase: string;
    public useRegEx: boolean;
    public ignoreCase: boolean = true;

}

export class Phrase extends PhraseProperties {

    public phraseId: string;

}

export class CapturePhrase extends Phrase {
    public requirePreviousPhrase: boolean = false;
    public duration: number = null;
}

export class Tag {
    public tagId: string;
    public name: string;
    public description: string;
}

export class DkpEntryModel {

    public entryId: string = null;
    public timeStamp: Date = new Date();
    public character: string = '';
    public item: string = '';
    public dkp: number = 0;
    public entered: boolean = false;
    public dateEntered: Date = null;

}

export class StylePropertiesModel {
    
    public fontFamily: string = 'Roboto';
    public fontSize: number = 14;
    public lineHeight: number = 90;
    public fontWeight: number = 400;
    public fontColor: string = '#ffffff';
    public fontTransparency: number = 1;
    public showBorder: boolean = true;
    public borderColor: string = '#000000';
    public borderIntensity: number = 1;
    public showGlow: boolean = true;
    public glowColor: string = '#000000';
    public glowIntensity: number = 1;
    public glowSize: number = 5;
    public paddingLeft: number = 0;
    public paddingRight: number = 0;
    public paddingTop: number = 0;
    public paddingBottom: number = 0;
    public position: 'inline' | 'block' = 'inline';
    public justify: 'left' | 'center' | 'right' = 'left';

    public static applyStyles( el: HTMLElement, style: StylePropertiesModel ): void {
        // TODO: This method should execute the method from core.js, via the api.
        if ( el ) {
            el.style.fontFamily = `"${style.fontFamily}"`;
            el.style.fontSize = `${style.fontSize}px`;
            el.style.lineHeight = `${( style.lineHeight > 10 ? style.lineHeight : 90 ) / 100}em`;
            el.style.fontWeight = `${style.fontWeight > 0 ? style.fontWeight : 300}`;
            el.style.color = style.fontColor;
            el.style.opacity = style.fontTransparency.toString();

            el.style.paddingLeft = style.paddingLeft > 0 ? `${style.paddingLeft}px` : null;
            el.style.paddingRight = style.paddingRight > 0 ? `${style.paddingRight}px` : null;
            el.style.paddingTop = style.paddingTop > 0 ? `${style.paddingTop}px` : null;
            el.style.paddingBottom = style.paddingBottom > 0 ? `${style.paddingBottom}px` : null;

            el.style.fontWeight = style.fontWeight.toString();
            el.style.display = style.position === 'inline' ? 'inline-block' : 'block';
            
            let textShadow = '';

            if ( style.showBorder ) {
                textShadow += window.api.utils.styles.textOutline( style.borderColor, style.borderIntensity );
            }

            if ( style.showGlow ) {
                textShadow += `${style.showBorder ? ', ' : ''}${window.api.utils.styles.textGlow( style.glowColor, style.glowSize, style.glowIntensity )}`;
            }

            el.style.textShadow = textShadow.trim();
            el.style.textAlign = style.justify;
        }
    }

    public static getHashValue( styles: StylePropertiesModel ): string {
        return `${styles.fontFamily}${styles.fontSize}${styles.lineHeight}${styles.fontWeight}${styles.fontColor}${styles.fontTransparency}${styles.showBorder}${styles.borderColor}${styles.borderIntensity}${styles.showGlow}${styles.glowColor}${styles.glowIntensity}${styles.glowSize}${styles.paddingLeft}${styles.paddingRight}${styles.paddingTop}${styles.paddingBottom}${styles.position}${styles.justify}`;
    }
}

export class FctStylesModel {

    public fctDmgOutStyle: StylePropertiesModel = null;
    public fctDmgInStyle: StylePropertiesModel = null;
    public fctSpellDmgOutStyle: StylePropertiesModel = null;
    public fctSpellDmgInStyle: StylePropertiesModel = null;
    public fctHealingOutStyle: StylePropertiesModel = null;
    public fctHealingInStyle: StylePropertiesModel = null;
    public fctSkillStyle: StylePropertiesModel = null;

}

export class TextOverflowModel {

    public whiteSpace: 'nowrap' | 'normal' = 'nowrap';
    public overflow: 'hidden'|'visible' = 'hidden';
    public textOverflow: 'clip' | 'ellipsis' = 'clip';

}

export class OverlayWindowModel {

    public overlayId: string = null;
    public windowHeight: number = null;
    public windowWidth: number = null;
    public x: number = null;
    public y: number = null;
    public name: string = '';
    public description: string;
    public overlayType: 'Log' | 'Alert' | 'Timer' | 'FCT' | 'Chart' | '' = '';
    public fontFamily: string = 'Roboto';
    public horizontalAlignment: string = 'center';
    public verticalAlignment: string = 'bottom';
    public fontSize: number = 14;
    public lineHeight: number = 90;
    public fontWeight: number = 400;
    public fontColor: string = '#ffffff';
    public fontTransparency: number = 1.0;
    public backgroundColor: string = '#000000';
    public backgroundTransparency: number = 0.0;
    public borderColor: string = '#000000';
    public borderTransparency: number = 0.0;
    public timerSortType: TimerSortTypes = TimerSortTypes.Ascending;
    public timerColor: string = '#008000';
    public timerBackgroundColor: string = '#0080004b';
    public displayId: number;
    public displayBounds: Electron.Rectangle;
    
    public textOverflow: TextOverflowModel = new TextOverflowModel();
    public showTextBorder: boolean = false;
    public textBorderColor: string = '#000000';
    public textBorderIntensity: number = 1;

    public showTextGlow: boolean = false;
    public textGlowColor: string = '#000000';
    public textGlowIntensity: number = 1;
    public textGlowSize: number = 10;

    public groupByTarget: boolean = false;
    public groupHeaderSize: number = 40;
    public groupHeaderWeight: number = 400;
    public groupHeaderColor: string = '#ffffff';
    public groupMinWidth: number = 200;
    public showTimeRemaining: boolean = false;
    public hideTargetLabel: boolean = false;

    public reverse: boolean = false;

    public isValid (): boolean {
        return name != null && this.overlayType != null;
    }

}

export class CharacterOptionModel {
    
    public characterId: string;
    public name: string;
    public server: string;
    public class: string;
    
}

export class DataTickModel {

    public characterOptions: CharacterOptionModel[] = [];
    public dkpEntries: DkpEntryModel[] = [];
    public logFile: string;
    public voiceIndex: number;
    public masterVolume: number = 100;
    public speechVolume: number = 100;
    public audioVolume: number = 100;
    public triggers: TriggerModel[] = [];
    public overlays: OverlayWindowModel[] = [];
    public enableFct: boolean = false;
    public fctShowCriticalsInline: boolean = false;
    public damageDealtOverlayId: string;
    public damageReceivedOverlayId: string;
    public hasExtendedDotFocus: boolean = false;
    public extendedDotFocusPercent: number = 0;
    public extendedDotFocusDecayLevel: number = 1;
    public phoneticTransforms: Record<string, string> = {};
    public ignoredGinaObjects: string[] = [];
    public folders: TriggerFolder[] = [];
    public fctStyles: FctStylesModel;
    public enableQuickShareImports: boolean = true;
    public quickShareAuthorsListType: QuickShareAuthorListTypes;
    public quickShareAuthorsList: string[] = [];
    public baseSpeakingRate: number = 1;
    public characterDisabledTriggers: {
        characterId: any;
        disabledTriggers: string[];
    }[] | undefined = undefined;
    public triggerProfileDisabledTriggers: {
        triggerProfileId: any;
        disabledTriggers: string[];
    }[] | undefined = undefined;
    public triggerChanges: boolean = false;
    
}

export class VariableAssignment {
    public name: string;
    public value: string;
}

export class TriggerSubAction {
    
    public actionId: string;
    public variableValues: VariableAssignment[] = [];

}

export class TriggerActionProperties {
    
    @TriggerPackageProperty( {
        propertyType: TriggerPackageExportTypes.OverlayId,
        name: 'Action Primary Overlay',
        description: 'For timer time actions, this will be where the timer displays.  For text type actions, this is where the text will be displayed.'
    } )
    public overlayId: string = null;

    public duration: number = null;
    public storageDuration: string = null;
    /** @deprecated Use showDuration instead. */
    public showRemainingDuration: boolean = false;
    public showDuration: boolean = false;
    public repeatTimer: boolean = false;
    public repeatCount: number = null;
    public variableName: string = null;
    public storeLiteralDefinition: string = null;
    public storeValueText: string = null;
    public alwaysReplaceValue: boolean = false;
    public onlyStoreUsedValues: boolean = false;
    public loopBackForValue: boolean = false;
    public restartBehavior: TimerRestartBehaviors = null;
    public onlyExecuteInDev: boolean = false;
    public overrideTimerColor: string = null;
    public timerBackgroundColor: string = null;
    public useCustomColor: boolean = false;
    public timerIcon: string = null;
    public timerIconDef: string = null;
    public interruptSpeech: boolean = false;
    public speechVolume: number = 100;
    public speechRate: number = 1;
    public speakNext: boolean = false;
    public hideTimer: boolean = false;
    public hideConditions: TriggerCondition[] = [];
    public castTime: number = null;
    public onlyUseAaBeneficialFocus: boolean = false;
    public skipBenCastingTimeFocus: boolean = false;
    public variableStorageType: string = 'localVariable';
    public flash: boolean = false;
    public storeDuration: boolean = false;

    public endingSoonSubActions: TriggerSubAction[] = [];
    public endedSubActions: TriggerSubAction[] = [];

    public ifEndingSoon: boolean = false;
    public endingSoonShowTimer: boolean = false;
    public endingDuration: number = null;
    public endingSoonChangeColor: boolean = false;
    public endingSoonColor: string = null;
    public endingSoonBackgroundColor: string = null;
    
    public endingSoonDisplayText: boolean = false;
    @TriggerPackageProperty( {
        propertyType: TriggerPackageExportTypes.OverlayId,
        name: 'Ending Soon Text Overlay',
        description: 'For timer type actions, when text is displayed when ending soon, this is the overlay that text will appear.'
    } )
    public endingSoonTextOverlayId: string = null;
    public endingSoonText: string = null;
    public endingSoonTextDuration: number = null;

    public endingSoonSpeak: boolean = false;
    public endingSoonSpeakPhrase: string = null;
    public endingSoonInterruptSpeech: boolean = false;

    public endingClipboard: boolean = false;
    public endingClipboardText: string = null;

    public endingPlayAudio: boolean = false;
    @TriggerPackageProperty( {
        propertyType: TriggerPackageExportTypes.AudioFileId,
        name: 'Ending Soon Audio File',
        description: 'For timer type actions, when audio is played when ending soon, this is the audio file to play.'
    } )
    public endingPlayAudioFileId: string = null;

    public remainAfterEnded: boolean = false;
    public notifyWhenEnded: boolean = false;
    public remainDuration: number = null;
    public remainUnlessEndedEarly: boolean = false;
    
    public endedDisplayText: boolean = false;
    @TriggerPackageProperty( {
        propertyType: TriggerPackageExportTypes.OverlayId,
        name: 'Ended Text Overlay',
        description: 'For timer type actions, when text is displayed when the timer ends, this is the overlay that text will appear.'
    } )
    public endedTextOverlayId: string = null;
    public endedText: string = null;
    public endedTextDuration: number = null;
    
    public endedClipboard: boolean = false;
    public endedClipboardText: string = null;

    public endedSpeak: boolean = false;
    public endedSpeakPhrase: string = null;
    public endedInterruptSpeech: boolean = false;

    public endedPlayAudio: boolean = false;
    @TriggerPackageProperty( {
        propertyType: TriggerPackageExportTypes.AudioFileId,
        name: 'Ended Audio File',
        description: 'For timer type actions, when audio is played when the timer ends, this is the audio file to play.'
    } )
    public endedPlayAudioFileId: string = null;

    public endedChangeColor: boolean = false;
    public endedColor: string = null;
    public endedBackgroundColor: string = null;
    
    public excludeTargets: Phrase[] = [];
    public endEarlyPhrases: Phrase[] = [];
    public resetCounterPhrases: Phrase[] = [];

    @TriggerPackageProperty( {
        propertyType: TriggerPackageExportTypes.AudioFileId,
        name: 'Audio File',
        description: 'For audio actions, this is the audio file that plays.'
    } )
    public audioFileId: string = null;
    public audioVolume: number = 100;

    public textUseCustomFont: boolean = false;
    public textFont: string = null;
    public textWeight: number = null;

    public textUseCustomSize: boolean = false;
    public textSize: number = null;
    public textSpacing: number = null;

    public textUseCustomColor: boolean = false;
    public textColor: string = null;

    public textUseCustomBorder: boolean = false;
    public textBorderColor: string = null;
    public textBorderIntensity: number = null;
    
    public textUseCustomGlow: boolean = false;
    public textGlowColor: string = null;
    public textGlowIntensity: number = null;
    public textGlowSize: number = null;

    public createListPhrases: string[] = [];
    public autoEnumerateList: boolean = false;
    public manualEnumerateList: boolean = false;
    public listRegexVarName: string = null;
    public autoEnumerateSpecifyTime: boolean = false;
    public autoEnumerateUseVariable: boolean = false;
    public autoEnumerateListTimerName: string = null;
    public enableListEnrollment: boolean = false;
    public listEnrollmentSkipPhrase: string = null;
    public listEnrollmentSkipVarName: string = null;
    public listEnrollmentRemovePhrase: string = null;
    public listEnrollmentRemoveVarName: string = null;
    public listEnrollmentAddPhrase: string = null;
    public listEnrollmentAddVarName: string = null;
    public listEnrollmentShowTimer: boolean = false;
    public listEnumerateBeginPhrase: string = null;
    public listEnumerateEndPhrase: string = null;
    public listManualEnumeratePhrase: string = null;
    public listEnableActionTracking: boolean = false;
    public listActionTrackingPhrase: string[] = [];
    public listActionTrackingVarName: string = null;
    public listTimerActionId: string = null;
    public useBackground: boolean = false;
    public listBoxName: string = null;
    public listEnrollmentDeactivatePhrase: string = null;
    public listEnrollmentActivatePhrase: string = null;

    public listEnableTopTimer: boolean = false;
    public listTopTimerEnum: boolean = false;
    public listTopTimerClearOnDeactivate: boolean = false;
    public listTopTimerPhrase: string[] = [];
    public listTopTimerDuration: number = null;
    public listTopHide: boolean = false;
    
    public listEnableBottomTimer: boolean = false;
    public listBottomTimerEnum: boolean = false;
    public listBottomTimerClearOnDeactivate: boolean = false
    public listBottomTimerPhrase: string[] = [];
    public listBottomTimerDuration: number = null;
    public listBottomHide: boolean = false;
    
    public staticPosition: Rectangle = null;
    
}

export class TriggerAction extends TriggerActionProperties {

    public actionId: string;
    public actionType: ActionTypes;
    /**
     * Which feature a Features action runs. Missing or empty runs Death Recap, 'push-recap' runs
     * Push Recap.
     */
    public featureKey?: string;
    public phrases: string[] = [];
    public name: string;
    public displayText: string;
    public secondaryPhrases: string[] = [];








    
    /**
     * Returns a list of all variable names used in the given action.
     * 
     * @param action The action to query.
     */
    public static findVariableNames( action: TriggerAction ): string[] {
        let r = /(?<variableName>[$|#]\{\S+?\})/gi;

        let variableNames = StringUtility.MatchAll( action.displayText, r, 'variableName' );
        action.excludeTargets.forEach( f => {
            variableNames = Array.prototype.concat( variableNames, StringUtility.MatchAll( f.phrase, r, 'variableName' ) );
        } );
        action.endEarlyPhrases.forEach( f => {
            variableNames = Array.prototype.concat( variableNames, StringUtility.MatchAll( f.phrase, r, 'variableName' ) );
        } );
        action.resetCounterPhrases.forEach( f => {
            variableNames = Array.prototype.concat( variableNames, StringUtility.MatchAll( f.phrase, r, 'variableName' ) );
        } );

        // A modifier is not part of the name, so ${Target.upper} asks for no value of its own.
        return _.uniq( variableNames.map( name => name.replace( /(?:\.(?:number|upper|lower|capitalize)){1,3}\}$/i, '}' ) ) );
    }










    /**
     * Resets the ids of all sub-objects in the given action.
     * 
     * @param action The action to reset.
     */
    public static resetActionIds( action: TriggerAction ): void {

        action.actionId = nagId();
        action.hideConditions?.forEach( condition => condition.conditionId = nagId() );
        action.endingSoonSubActions?.forEach( subAction => subAction.actionId = nagId() );
        action.endedSubActions?.forEach( subAction => subAction.actionId = nagId() );
        action.excludeTargets?.forEach( phrase => phrase.phraseId = nagId() );
        action.endEarlyPhrases?.forEach( phrase => phrase.phraseId = nagId() );
        action.resetCounterPhrases?.forEach( phrase => phrase.phraseId = nagId() );

    }
}

export class OwnedTriggerAction extends TriggerAction {
    public triggerId: string;
    public triggerName: string;
    public phrase: string;
    public storeLocation: 'gina' | 'nag';
}

export class DuplicateTriggerAction {

    public triggerId: string = null;
    public phrase: string = null;
    public actions: OwnedTriggerAction[] = [];
    public subjectAction: TriggerAction;

}

export class OutsideResource {

    public get allakhazam(): boolean {
        return this.url.match( /^(http|https):\/\/.*\.allakhazam\.com.*/gi )?.length > 0;
    }

    public get eqSpellResources(): boolean {
        return this.url.match( /^(http|https):\/\/.*\.eqresource\.com.*/gi )?.length > 0;
    }
    
    public url: string;
    public name: string;
    public selected: boolean = false;

}

export class ScrapedClickEffect {
    public name: string;
    /** The cast time, in milliseconds. */
    public castTime: number;
    public classes: CharacterClassLevel[] = [];
}

export class ScrapedSpell {
    
    public name: string;
    public duration: number;
    public classes: CharacterClassLevel[] = [];
    public castOnOther: string;
    public castOnYou: string;
    public youCast: string;
    public gemIndex: number;
    public gemSrc: string;
    public targetType: string;
    /** The cast time, in milliseconds. */
    public castTime: number;
    public effectFades: string;
    public itemsWithEffect: OutsideResource[] = [];
    public itemClickOnly: boolean = false;
    
}

export class ScrapedAbility {
    
    public name: string;
    public duration: number;
    public castOnOther: string;
    public castOnYou: string;
    public gemIndex: number;
    public gemSrc: string;
    public cureType: string;
    public counters: number;
    public resistType: string;
    public resistMod: number;
    public stun: boolean;
    public manaDrain: boolean;
    public silence: boolean;
    public deathTouch: boolean;
    public deathTouchDuration: number;
    public npcsWithAbility: ScrapedNpc[] = [];
    public castTime: number;

}

export class ScrapedNpc {
    
    public name: string;
    public url: string;
    public zones: string[];
    public recast: number;

}

export class FocusEffectSettings {
    
    public hasExtendedDotFocus: boolean = false;
    public extendedDotFocusPercent: number = 0;
    public extendedDotFocusDecayLevel: number = 1;

}

export class TriggersProfileModel {
    
    public profileId: string;
    public name: string;
    public disabledTriggers: string[] = [];
    public disableTriggersByDefault: boolean = false;

}

export class CharacterModel {

    public characterId: string;
    public name: string;
    public class: string;
    public hasExtendedDotFocus: boolean;
    public extendedDotFocusPercent: number;
    public extendedDotFocusDecayLevel: number;
    public logFile: string;
    public server: string;
    public hasExtendedBeneficialFocus: boolean;
    public extendedBeneficialFocusPercent: number;
    public extendedBeneficialFocusDecayLevel: number;
    public extendedBeneficialFocusAaPercent: number;
    public hasBeneficialCastingSpeedFocus: boolean;
    public beneficialCastingSpeedFocusPercent: number;
    public beneficialCastingSpeedFocusAaPercent: number;
    public beneficialCastingSpeedFocusAaDurationLimit: number;
    public beneficialCastingSpeedFocusDecayLevel: number;
    public p99: boolean = false;
    public takp: boolean = false;
    public daybreak: boolean = false;
    public thj: boolean = false;
    public triggerProfile: string | undefined = undefined;
    public disabledTriggers: string[] = [];
    public disableTriggersByDefault: boolean = false;
    public disableFct: boolean = false;
    
}

export class NewCharacterOptionModel {
    
    public server: string;
    public options: CharacterModel[] = [];
    public service: 'THJ' | 'P99' | 'TAKP' | 'Daybreak' = 'Daybreak';

}

export class BaseFileModel {
    
    public fileId: string = null;
    public mediaType: MediaTypes = MediaTypes.Unknown;
    public fileName: string = null;

}

export class FileModel extends BaseFileModel {

    public physicalName: string = null;

}

export class PackageFileModel extends BaseFileModel {
    
    public contents: string;

}

export class QuickShareFileModel extends PackageFileModel { }

export class AuthorModel {
    public authorId: string;
    public name: string;
    public discord: string;
}

export class TriggerPackageVersion {
    
    public packageId: string;
    public versionId: string;
    public timestamp: Date;
    public name: string;
    public description: string;
    public author: string;
    public authorDiscord: string;

}

export class VersionHistory {

    public versionId: string;
    public timestamp: Date;
    public notes: string;

}

export class TriggerPackageVersionInfoModel {
    
    public TriggerPackageId: string;
    public CurrentVersionId: string;
    public TimeStamp: Date;

}

export class TriggerPackageTransferModel {

    public model: any;
    public notes: string;
    public name: string;
    public description: string;
    public files: PackageFileModel[] = [];
    public category: string;
    public tags: string[] = [];
    public privatePackage: boolean = false;
    
}

export class PackageFolder {

    public folderId: string;
    public name: string;
    public children: PackageFolder[] = [];

    /**
     * Returns the specified trigger folder in the given hierarchy.
     * 
     * @param folderId The id of the desired folder.
     * @param search The list of folders to query.
     * @returns 
     */
    public static findFolderById( folderId: string, search: PackageFolder[] ): PackageFolder {

        for ( let i = 0; i < search?.length; i++ ) {
            let folder = search[ i ].folderId === folderId ? search[ i ] : this.findFolderById( folderId, search[ i ].children );

            if ( folder ) {
                return folder;
            }
        }

    }

    /**
     * Returns a list of all direct and descendant child folders.
     * 
     * @param folder The starting folder.
     * @param descendantIds The current list of descendant folder ids.
     * @returns 
     */
     public static getDescendantFolderIds( folder: PackageFolder, descendantIds: string[] = null ): string[]{
        descendantIds = descendantIds ? descendantIds : [];

        descendantIds.push( folder.folderId );

        folder.children.forEach( c => this.getDescendantFolderIds( c, descendantIds ) );

        return descendantIds;
    }

}

export class PackageTrigger {

    public triggerId: string = null;
    public folderId: string = null;
    public name: string = '';
    public capturePhrases: CapturePhrase[] = [];
    public comments: string = '';
    public actions: TriggerAction[] = [];
    public captureMethod: string = 'Any match';
    public conditions: TriggerCondition[] = [];
    public classLevels: CharacterClassLevel[] = [];
    public useCooldown: boolean = false;
    public cooldownDuration: number = 0;
    public sequentialRestartBehavior: string = 'none';
    public hotkeys: TriggerHotkey[] = [];










    /**
     * Creates a new package trigger object from the given trigger model.
     * 
     * @returns Returns the created package trigger.
     * 
     * @param trigger The base trigger.
     */
    public static FromTrigger( trigger: TriggerModel ): PackageTrigger {
        let pTrg = new PackageTrigger();

        pTrg.triggerId = trigger.triggerId;
        pTrg.folderId = trigger.folderId;
        pTrg.name = trigger.name;
        pTrg.capturePhrases = _.cloneDeep( trigger.capturePhrases );
        pTrg.comments = _.cloneDeep( trigger.comments );
        pTrg.actions = _.cloneDeep( trigger.actions );
        pTrg.captureMethod = _.cloneDeep( trigger.captureMethod );
        pTrg.conditions = _.cloneDeep( trigger.conditions );
        pTrg.classLevels = _.cloneDeep( trigger.classLevels );
        pTrg.hotkeys = _.cloneDeep( trigger.hotkeys );
        pTrg.useCooldown = trigger.useCooldown;
        pTrg.cooldownDuration = trigger.cooldownDuration;

        // Reset hotkey quick action status.
        pTrg.hotkeys?.forEach( h => h.quickAction = false );

        pTrg.actions.forEach( action => {
            // Reset the list position.
            if ( action.actionType === ActionTypes.List ) {
                action.staticPosition = undefined;
            }
        } );

        return pTrg;
    }










    /**
     * Converts the given package trigger to a trigger model.
     * 
     * @returns Returns the converted trigger model.
     * 
     * @param packageTrigger The package trigger to convert.
     */
    public static ToTrigger( packageTrigger: PackageTrigger ): TriggerModel {
        let trg = new TriggerModel();

        trg.triggerId = packageTrigger.triggerId;
        trg.folderId = packageTrigger.folderId;
        trg.name = packageTrigger.name;
        trg.capturePhrases = _.cloneDeep( packageTrigger.capturePhrases ) ?? [];
        trg.comments = _.cloneDeep( packageTrigger.comments ) ?? '';
        trg.actions = _.cloneDeep( packageTrigger.actions ) ?? [];
        trg.captureMethod = _.cloneDeep( packageTrigger.captureMethod ) ?? 'Any match';
        trg.conditions = _.cloneDeep( packageTrigger.conditions ) ?? [];
        trg.classLevels = _.cloneDeep( packageTrigger.classLevels ) ?? [];
        trg.useCooldown = packageTrigger.useCooldown === true;
        trg.cooldownDuration = packageTrigger.cooldownDuration;
        trg.sequentialRestartBehavior = packageTrigger.sequentialRestartBehavior;

        return trg;
    }










    /**
     * Returns true if the details of the package trigger match the details of 
     * the installed trigger.
     * 
     * @param packageTrigger The package trigger.
     * @param trigger The trigger to check against.
     */
    public static matchesTrigger( packageTrigger: PackageTrigger, trigger: TriggerModel ): string[] {
        let changes: string[] = [];
        // TODO: Targeted package updates by trigger/folder.
        // TODO: When updating a trigger, if you're the author of that trigger and the trigger is in a package, you should be able to update the package.
        
        if ( packageTrigger.triggerId !== trigger.triggerId ) {
            return changes;
        }
        
        if ( packageTrigger.folderId !== trigger.folderId ) {
            changes.push( 'Folder' );
        }

        if ( packageTrigger.name !== trigger.name ) {
            changes.push( 'Name' );
        }

        if ( packageTrigger.useCooldown !== trigger.useCooldown ) {
            changes.push( 'Use Cooldown' );
        }

        if ( packageTrigger.cooldownDuration !== trigger.cooldownDuration ) {
            changes.push( 'Cooldown Duration' );
        }

        if ( packageTrigger.comments !== trigger.comments ) {
            changes.push( 'Comments' );
        }

        if ( packageTrigger.captureMethod !== trigger.captureMethod ) {
            changes.push( 'Capture Method' );
        }

        if ( !_.isEqual( packageTrigger.capturePhrases, trigger.capturePhrases ) ) {
            changes.push( 'Capture Phrase(es)' );
        }

        if ( !_.isEqual( packageTrigger.actions, trigger.actions ) ) {
            changes.push( 'Action(s)' );
        }

        if ( !_.isEqual( packageTrigger.conditions, trigger.conditions ) ) {
            changes.push( 'Condition(s)' );
        }

        if ( !_.isEqual( packageTrigger.classLevels, trigger.classLevels ) ) {
            changes.push( 'Class Info' );
        }
        
        
        return changes;
    }
}

export const TriggerPackageCategories: string[] = [ 'Raids', 'Spells', 'Community', 'Other' ];

export class TriggerPackageModel {
    public triggers: PackageTrigger[] = [];
    public folders: PackageFolder[] = [];
    public detrimentalOverlayId: string;
    public beneficialOverlayId: string;
    public textOverlayId: string;
    public packageOverlays: OverlayWindowModel[] = [];
    public primaryDisplaySize: Electron.Size;
}

export class TriggerPackageListModel {
    
    public triggerPackageId: string;
    public versionId: string;
    public timestamp: Date;
    public files: PackageFileModel[] = [];
    public author: string;
    public authorDiscord: string;
    public trustedAuthor: boolean = false;
    public name: string;
    public description: string;
    public category: string;
    public tags: string[] = [];
    public privatePackage: boolean = false;
    public isAuthor: boolean = false;

}

export class TriggerPackageMetaModel {
    
    public triggerPackageId: string;
    public versionId: string;
    public timestamp: Date;
    public model: TriggerPackageModel = new TriggerPackageModel();
    public files: PackageFileModel[] = [];
    public author: string;
    public authorDiscord: string;
    public trustedAuthor: boolean = false;
    public name: string;
    public versionHistory: VersionHistory[];
    public description: string;
    public category: string;
    public tags: string[] = [];
    public privatePackage: boolean = false;

}

export class QuickShareFctModel {

    public fctGroups: FctCombatGroup[] = [];
    public overlays: OverlayWindowModel[] = [];
    public primaryDisplaySize: Electron.Size;

}

export class QuickShareModel {
    
    public triggers: PackageTrigger[] = [];
    public folders: PackageFolder[] = [];
    public detrimentalOverlayId: string;
    public beneficialOverlayId: string;
    public textOverlayId: string;
    public overlays: OverlayWindowModel[] = [];
    public primaryDisplaySize: Electron.Size;

}

export class QuickShareFctMetaModel {

    public quickShareId: string;
    public versionId: string;
    public timeStamp: Date;
    public model: QuickShareFctModel = new QuickShareFctModel();
    public author: string;
    public authorDiscord: string;
    public trustedAuthor: boolean = false;

}

export class QuickShareMetaModel {

    public quickShareId: string;
    public versionId: string;
    public timeStamp: Date;
    public model: QuickShareModel = new QuickShareModel();
    public author: string;
    public authorDiscord: string;
    public trustedAuthor: boolean = false;
    public stageNewTriggers: boolean = false;

}










/**
 * One thing an install skipped or changed, as the install report lists it. For a skipped sound the
 * trigger fields are empty and soundFileName says which sound it was.
 */
export class ShareReportItem {

    public kind: 'skipped' | 'corrected' | 'soundSkipped' = 'skipped';
    /** The id of the trigger a correction was made to, so a report can cover only some triggers. */
    public triggerId?: string;
    public triggerName: string = '';
    /** The folders the trigger is in, such as 'Raid / Stage 2'. */
    public folderPath: string = '';
    /** The JSON path of the value that Nag corrected, such as 'actions[0].flash'. */
    public field?: string;
    /** Why the trigger or sound was skipped, or what was wrong with the field. */
    public reason: string = '';
    /** The names of the triggers that use a skipped sound. */
    public usedBy?: string[];
    public soundFileName?: string;

}










/**
 * What the app reports after installing a package or quick share: whether it was installed, how
 * many triggers it held and how many were installed, and what was skipped or changed on the way,
 * item by item.
 */
export class ShareInstallResult {

    public installComplete: boolean = false;
    /** How many triggers the share held. */
    public receivedCount: number = 0;
    /** How many triggers were installed. */
    public installedCount: number = 0;
    /** How many triggers had a change that is worth reporting. */
    public correctedCount: number = 0;
    public skippedCount: number = 0;
    public soundSkippedCount: number = 0;
    /** What was skipped or changed. The list is cut when it is very long, see omittedItemCount. */
    public items: ShareReportItem[] = [];
    /** How many items were counted but left out of the list, because the list was full. */
    public omittedItemCount: number = 0;










    /**
     * Returns true when something was skipped or changed, so the user has a report to read.
     *
     * @param result The result of the install.
     */
    public static hasFindings( result: ShareInstallResult ): boolean {
        return result.skippedCount > 0 || result.correctedCount > 0 || result.soundSkippedCount > 0;
    }










    /**
     * Returns a sentence about the sender's own triggers that were left out of, or trimmed in, an
     * outgoing share, or an empty text when everything went as is. Worded for the sender: the
     * triggers are theirs and still work in their profile, they just can't travel in a share.
     *
     * @param result The result of checking the outgoing share.
     */
    public static describeOutgoingRepairs( result: ShareInstallResult ): string {

        const sentences: string[] = [];

        if ( result.skippedCount > 0 ) {
            const isSingle = result.skippedCount === 1;
            const skippedNames = ( result.items ?? [] ).filter( item => item.kind === 'skipped' ).slice( 0, 3 ).map( item => item.triggerName );
            const names = skippedNames.length > 0 ? ' (' + skippedNames.join( ', ' ) + ')' : '';

            sentences.push( result.skippedCount + ( isSingle ? ' trigger was' : ' triggers were' ) + ' left out because ' + ( isSingle ? 'it can\'t' : 'they can\'t' ) + ' be shared' + names + '.' );
        }

        if ( result.correctedCount > 0 ) {
            sentences.push( result.correctedCount + ( result.correctedCount === 1 ? ' trigger was' : ' triggers were' ) + ' trimmed to fit the share limits.' );
        }

        return sentences.join( ' ' );
    }










    /**
     * Adds several results together. The total is complete only when every result is complete.
     *
     * @param results The results to add together.
     */
    public static combine( results: ShareInstallResult[] ): ShareInstallResult {

        const total = new ShareInstallResult();

        total.installComplete = results.every( result => result.installComplete );

        results.forEach( result => {
            total.receivedCount += result.receivedCount ?? 0;
            total.installedCount += result.installedCount ?? 0;
            total.correctedCount += result.correctedCount ?? 0;
            total.skippedCount += result.skippedCount ?? 0;
            total.soundSkippedCount += result.soundSkippedCount ?? 0;
            total.omittedItemCount += result.omittedItemCount ?? 0;
            total.items = total.items.concat( result.items ?? [] );
        } );

        // The list stays as short as the one the cleaning builds, and what does not fit is counted.
        if ( total.items.length > maxReportItems ) {
            total.omittedItemCount += total.items.length - maxReportItems;
            total.items = total.items.slice( 0, maxReportItems );
        }

        return total;
    }










    /**
     * Adds the sounds that could not be installed to the result, so they are reported with the
     * triggers.
     *
     * @param result The result to add the sounds to.
     * @param soundItems The report items of the skipped sounds.
     */
    public static addSoundItems( result: ShareInstallResult, soundItems: ShareReportItem[] ): void {
        result.items = result.items.concat( soundItems );
        result.soundSkippedCount += soundItems.length;

        if ( result.items.length > maxReportItems ) {
            result.omittedItemCount += result.items.length - maxReportItems;
            result.items = result.items.slice( 0, maxReportItems );
        }
    }










    /**
     * Returns the text to show the user after an install. This is the success message when all
     * went well. It is a sentence about what was skipped or corrected when something was. It is a
     * failure message when nothing could be installed.
     *
     * @param result The result of the install.
     * @param successMessage The message to show when the install worked and nothing was left out.
     * @param shareName The name of what was installed.
     */
    public static describeOutcome( result: ShareInstallResult, successMessage: string, shareName: string ): string {

        if ( !result.installComplete ) {
            return 'The install failed because the shared data is damaged.';
        }

        if ( !ShareInstallResult.hasFindings( result ) ) {
            return successMessage;
        }

        return `Installed "${shareName}": ${result.installedCount} of ${describeCount( result.receivedCount, 'trigger' )}. ${describeReportCounts( result )}.`;
    }

}










/**
 * The report of one install, as the report window shows it and the app log records it. It has
 * the name of what was installed, the counts, and what was skipped or changed.
 */
export class ShareInstallReport {

    public shareName: string = '';
    /** False when the install failed, so the report says so instead of "0 of N". */
    public isInstallComplete: boolean = true;
    public receivedCount: number = 0;
    public installedCount: number = 0;
    public skippedCount: number = 0;
    public correctedCount: number = 0;
    public soundSkippedCount: number = 0;
    public items: ShareReportItem[] = [];
    public omittedItemCount: number = 0;










    /**
     * Creates the report of an install.
     *
     * @param shareName The name of what was installed.
     * @param result The result of the install, with its skipped sounds added.
     */
    public static fromResult( shareName: string, result: ShareInstallResult ): ShareInstallReport {
        return Object.assign( new ShareInstallReport(), {
            shareName: shareName,
            isInstallComplete: result.installComplete,
            receivedCount: result.receivedCount,
            installedCount: result.installedCount,
            skippedCount: result.skippedCount,
            correctedCount: result.correctedCount,
            soundSkippedCount: result.soundSkippedCount,
            items: result.items,
            omittedItemCount: result.omittedItemCount,
        } );
    }

}










/** A quick share model after it was cleaned (null when unusable), with the repair report. */
export class SanitizedQuickShare {

    public model: QuickShareModel | null = null;
    public repairReport: ShareInstallResult = new ShareInstallResult();

}










export class QuickShareTransferModel {

    public model: any;
    public notes: string;
    public files: QuickShareFileModel[] = [];
    
}

export class QuickShareFctTransferModel {

    public model: any;
    public notes: string;
    
}

export class QuickShareVersion {
    
    public quickShareId: string;
    public versionId: string;
    public timestamp: Date;

}










/**
 * The payload stored in a .nag file's share.json. It is exactly the data the receive quick
 * share dialog opens with.
 */
export class ShareFilePayload {

    public quickShares: QuickShareMetaModel[] = [];
    public files: QuickShareFileModel[] = [];

}










/**
 * The manifest.json of a .nag file, which says which app and version wrote it and what it
 * holds.
 */
export class ShareFileManifest {

    public app: string;
    public version: string;
    public type: string;

}










/** A non-fatal problem found while reading a share file, shown to the user before the import. */
export class ShareFileWarning {

    /** The warning code: 'newerVersion'. */
    public code: string;
    public fileVersion: string;
    /** Unknown action keys and types, up to 10; null when the check could not run. */
    public unknownKeys: string[] | null = [];
    /** The true number of unknown entries, which can exceed the 10 listed. */
    public unknownCount = 0;

}










/** The result of opening or reading a share file. */
export class ShareFileReadResult {

    public ok: boolean;
    public payload?: ShareFilePayload;
    /** Null when the file was a raw json share. */
    public manifest?: ShareFileManifest | null;
    public warnings?: ShareFileWarning[];
    /**
     * One of: wrongType, tooLarge, unpackTooLarge, notNagFile, damaged, zipUnavailable,
     * cancelled.
     */
    public code?: string;
    public fileName: string;
    public details?: string;

}










/** The result of saving a share file. */
export class ShareFileSaveResult {

    public ok: boolean;
    public filePath?: string;
    /** One of: cancelled, tooLarge, writeFailed. */
    public code?: string;
    public details?: string;

}

export class OverlayBoundsChangedEventArgs {

    public overlayId: string;
    public bounds: Rectangle;
    public displayId: number;
    public displayBounds: Electron.Rectangle;
    /** True when the main process already saved this position, so it is not an unsaved edit. */
    public persisted?: boolean;

}

export class DialogEventArgs {
    
    public code: string;

}

export class LogFileLocation {

    public lineNo: number;
    public description: string;
    public raw: string;
    public timestamp: Date;
    public logFilePath: string;

}

export class IpcMessage<T> {

    public id: string;

    constructor( public value: T ) {
        this.id = nagId();
    }

}

export class DeathRecapPreferences {
    triggerId: string = null;
    engageMode: 'off' | 'hotkey' | 'automatic' = 'off';
    hotkeyPhrase: string = null;
}

const pushRecapEmote = 'wonders who is pushing';
export const pushRecapHotkeyCommand = `/hot "Push Recap" /em ${pushRecapEmote}.`;

/**
 * Settings for the Push Recap hotkey pop-up, mirrored from the main process
 * so the Settings tab can edit them.
 */
export class PushRecapPreferences {
    quietGapSeconds: number = 30;
    showTab: boolean = false;
    saveRecaps: boolean = true;
    /** Landing messages (the text after the mob name) that the proc tables, the timeline and the
     * Procs column leave out. */
    hiddenProcTexts: string[] = [];
    /** The minimum damage slider and table sorts the Push tab remembers; null until first save. */
    tabView: PushTabView | null = null;
}










/**
 * What the Push tab remembers between sessions.  A sort is stored per table, by column key.
 */
export interface PushTabView {
    minDamage: number;
    sorts: { [ table: string ]: { key: string, direction: 'asc' | 'desc' } };
}

export class VersionNumber {
    
    public major: number;
    public minor: number;
    public revision: number;
    /** True for pre-release versions, e.g. 0.2.27-beta.1, which come before 0.2.27. */
    public prerelease: boolean;

    constructor( private version: string ) {
        if ( version == null )
            throw new Error( 'Version number not provided!' );
        
        let parts = /(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?/.exec( version );
        if ( !parts ) {
            throw new Error( 'Invalid version number!' );
        }
        this.major = +parts[ 1 ];
        this.minor = +parts[ 2 ];
        this.revision = +parts[ 3 ];
        this.prerelease = !!parts[ 4 ];
    }

    /**
     * Returns -1 if a is less than b, 0 if a equals b, 1 if a is greater than b.
     * 
     * @param a Version number a.
     * @param b Version number b.
     */
    public static CompareVersions( a: VersionNumber, b: VersionNumber ): number {
        let aMj = a.major * 1000000;
        let bMj = b.major * 1000000;
        let aMn = a.minor * 1000;
        let bMn = b.minor * 1000;
        let aRv = a.revision;
        let bRv = b.revision;
        // A pre-release sorts just below its release.
        let aV = ( aMj + aMn + aRv ) * 2 - ( a.prerelease ? 1 : 0 );
        let bV = ( bMj + bMn + bRv ) * 2 - ( b.prerelease ? 1 : 0 );
        
        if ( aV < bV ) {
            return -1;
        } else if ( aV === bV ) {
            return 0;
        } else {
            return 1;
        }

    }
}

export class QuitFailureData {
    code: 'backup' | null;
}

export class Progress {
    
    public completePercent: number;
    public label: string;
    public isComplete: boolean = false;

}

export class SimulationProgress extends Progress {
    
    public lineIndex: number;
    public msRemaining: number;
    public simulationPaused: boolean = false;

}

export class Range {
    
    constructor( public start?: number, public end?: number ) {
        this.start = this.start === null || this.start === undefined ? 0 : this.start;
        this.end = this.end === null || this.end === undefined ? 0 : this.end;
    }
    public inclusive: boolean = true;

    public static toArray( value: Range ): number[] {
        let n: number[] = [];

        for ( let i = value.start ?? 0; i <= ( value.end ?? 0 ); i++ ) {
            n.push( i );
        }

        return n;
    }
}

export class ScheduledTask {

    public label: string;

    public second: undefined | number | number[] | Range;
    public secondNth: undefined | number;

    public minute: undefined | number | number[] | Range;
    public minuteNth: undefined | number;

    public hour: undefined | number | number[] | Range;
    public hourNth: undefined | number;

    public dayOfMonth: undefined | number | number[] | Range;
    public dayOfMonthNth: undefined | number;

    public month: undefined | number | number[] | Range;
    public monthNth: undefined | number;

    public dayOfWeek: undefined | number | number[] | Range;
    public dayOfWeekNth: undefined | number;

}

export enum LogMaintenancePlanTypes {
    
    BySize = 0,
    BySchedule = 1,

}

export class LogMaintenanceRules {

    public enableLogFileMaintenance: boolean = false;
    public maintenancePlan: LogMaintenancePlanTypes = LogMaintenancePlanTypes.BySize;
    public includeAllWatched: boolean = true;
    public includeLogFiles: string[] = [];
    public excludeLogFiles: string[] = [];
    public logSchedule: ScheduledTask | null;
    public maxLogFileSizeMb: number = 50;

}

export class SharedTriggerPermissions {

    public disableSharedGlowEffects: boolean = false;
    public disableAllGlowEffects: boolean = false;

}

export class ProgressModel {
    
    public logId: string;
    public progress: number = 0;
    public label: string;
    public message: string;
    public logType: LogTypes = LogTypes.info;
    public timestamp: Date;

}


export class ConsoleMessageModel {

    public timestamp: Date;
    public label: string;
    public message: string;
    public logType: LogTypes = LogTypes.info;
    public logId: string;
    public payload: any;
    public present: boolean | undefined = undefined;

    /** Text the console shows after the message as a link that copies it to the clipboard. */
    public copyableText: string | undefined = undefined;

}

export class TriggerParseHistoryModel extends ConsoleMessageModel {

    public parseId: string;
    public triggerId: string;
    public triggerName: string;
    public actionId: string;
    public actionTypeLabel: string;
    public phraseId: string;
    public renderedPhrase: string | string[];
    public unrenderedPhrase: string | string[];
    public conditionResults: Record<string, string[]>;
    public storedVariables: Record<string, string[]>;
    public counters: Record<string, {value: number, lastUpdate: Date, resetDelay: number}>;
    public regexResult: RegExpExecArray | undefined;
    public dependencyRegexResult: RegExpExecArray | undefined;
    public parseType: string;
    public deltaTime: number;
    public characterId: string;
    public characterName: string;
    public rawLogEntry: string;
    public error: any;
    public errorDescription: string;
    public duplicateCount: number = 0;

    public _modelHtml: string;

    public static sameError( a: TriggerParseHistoryModel, b: TriggerParseHistoryModel ): boolean {
        return a.logType === LogTypes.error &&
            b.logType === LogTypes.error &&
            a.triggerId === b.triggerId &&
            a.error === b.error &&
            a.errorDescription === b.errorDescription;
    }
    
}

// Flags for where the FCT hit should be displayed.
export enum HitStartPositionTypes {
    unset   = 0,
    left    = 1<<0,
    right   = 1<<1,
    bottom  = 1<<2,
    top     = 1<<3,
    random  = 1<<4,
}

export class CombatAnimations {

    public fountain: boolean = false;
    public scroll: boolean = false;

    public blowout: boolean = false;
    public fadeIn: boolean = false;
    public fadeOut: boolean = false;
    public grow: boolean = false;
    public shrink: boolean = false;

    public static getHashValue( animations: CombatAnimations ): string {
        let hash = '';

        hash += animations.fountain ? '1' : '0';
        hash += animations.scroll ? '1' : '0';
        hash += animations.blowout ? '1' : '0';
        hash += animations.fadeIn ? '1' : '0';
        hash += animations.fadeOut ? '1' : '0';
        hash += animations.grow ? '1' : '0';
        hash += animations.shrink ? '1' : '0';

        return hash;
    }

}

export class CombatTypes {
    
    public myHits: boolean = false;
    public otherHitsOnMe: boolean = false;
    public mySpellHits: boolean = false;
    public otherSpellHitsOnMe: boolean = false;
    public myHealing: boolean = false;
    public otherHealingOnMe: boolean = false;

    public myPetHits: boolean = false;
    public otherHitsOnMyPet: boolean = false;
    public myPetSpellHits: boolean = false;
    public otherSpellHitsOnMyPet: boolean = false;
    public myPetHealing: boolean = false;
    public otherHealingOnMyPet: boolean = false;

    public static getHashValue( combatTypes: CombatTypes ): string {
        let hash = '';

        hash += combatTypes.myHits ? '1' : '0';
        hash += combatTypes.myPetHits ? '1' : '0';
        hash += combatTypes.otherHitsOnMe ? '1' : '0';
        hash += combatTypes.otherHitsOnMyPet ? '1' : '0';
        hash += combatTypes.mySpellHits ? '1' : '0';
        hash += combatTypes.myPetSpellHits ? '1' : '0';
        hash += combatTypes.otherSpellHitsOnMe ? '1' : '0';
        hash += combatTypes.otherSpellHitsOnMyPet ? '1' : '0';
        hash += combatTypes.myHealing ? '1' : '0';
        hash += combatTypes.myPetHealing ? '1' : '0';
        hash += combatTypes.otherHealingOnMe ? '1' : '0';
        hash += combatTypes.otherHealingOnMyPet ? '1' : '0';

        return hash;
    }
}

export const CombatModifiers: string[] = [
    'unset',
    'normal',
    'critical',
    'crippling_blow',
    'flurry',
    'lucky',
    'twincast',
    'riposte',
    'strikethrough',
    'wild_rampage',
    'rampage',
    'assassinate',
    'headshot',
    'double_bow_shot',
    'deadly_strike',
    'finishing_blow',
    'slay_undead',
];

export class FctCombatGroup {

    public combatGroupId: string;
    public name: string;
    public overlayId: string;
    public combatTypes: CombatTypes = new CombatTypes();
    public valueStyles: StylePropertiesModel = new StylePropertiesModel();
    public sourceStyles: StylePropertiesModel = new StylePropertiesModel();
    public startingPosition: HitStartPositionTypes = HitStartPositionTypes.unset;
    public accumulateHits: boolean = false;
    public ignoreHits: boolean = false;
    public thresholdType: 'percent' | 'value' | 'dynamic' = 'percent';
    public thresholdValue: number | undefined = undefined;
    public thresholdPercent: number = 60;
    public combatAnimations: CombatAnimations = new CombatAnimations();
    public combatModifiers: string[] = [];

    public displayValue: number = 255;
    public displayType: string = 'hit';
    public displayBackground: 'light' | 'dark' | 'white' | 'black' | 'colors' | 'cycle' | 'chaos' = 'black';
    public editStylesType: 'value' | 'source' | 'animations' = 'value';

    public _animationCompletePercent: number = 0;
    public _animationComplete: boolean = true;
    public _animationIntervalId: number | undefined = undefined;
    public _animationResetTimeoutId: number | undefined = undefined;
    public _editorTabIndex: number = -1;
    public get editorTabIndex(): number {
        this._editorTabIndex = this._editorTabIndex > -1 ? this._editorTabIndex : this.overlayId?.length > 0 ? 0 : 1;
        return this._editorTabIndex;
    }

    public static getHashValue( group: FctCombatGroup ): string {
        let hash = '';

        hash += group.name;
        hash += group.overlayId;
        
        hash += CombatTypes.getHashValue( group.combatTypes );
        hash += StylePropertiesModel.getHashValue( group.valueStyles );
        hash += StylePropertiesModel.getHashValue( group.sourceStyles );

        hash += group.startingPosition;
        hash += group.accumulateHits ? '1' : '0';
        hash += group.ignoreHits ? '1' : '0';
        hash += group.thresholdType;
        hash += group.thresholdValue;
        hash += group.thresholdPercent;

        hash += CombatAnimations.getHashValue( group.combatAnimations );

        hash += group.combatModifiers.join( '' );

        return hash;
    }










    /**
     * Hydrates the model with the given data.
     * 
     * @returns Returns a new object of FctCombatGroup.
     * 
     * @param data The data to hydrate the model with.
     */
    public static hydrateModel( data: any ): FctCombatGroup {
        let m = Object.assign( new FctCombatGroup(), data );

        m.combatTypes = Object.assign( new CombatTypes(), data.combatTypes );
        m.valueStyles = Object.assign( new StylePropertiesModel(), data.valueStyles );
        m.sourceStyles = Object.assign( new StylePropertiesModel(), data.sourceStyles );
        m.combatAnimations = Object.assign( new CombatAnimations(), data.combatAnimations );
        
        m._animationCompletePercent = 0;
        m._animationComplete = true;
        m._animationIntervalId = undefined;
        m._animationResetTimeoutId = undefined;

        return m;
    }
}

export class DpsMeterSettings {
    
    public show: boolean = true;
    public autoFade: boolean = false;
    public showOnlyInCombat: boolean = false;
    public keepOnScreen: boolean = false;
    public fadeDelayMs: number = 5000;
    public fadeDurationMs: number = 5000;
    public fadeOpacity: number = 0.5;
    public encounterResetDelayMs: number = 8000;
    public encounterInactiveDelayMs: number = 8000;
    public playerInactiveDelayMs: number = 7000;
    public encounterMinimumDamage: number = 0;
    public highlightMyName: boolean = false;

}

export class PlayerInfo {

    public level: number;
    public className: string;
    public raceName: string;

}

export class ServerCombatModel {
    
    public server: string | undefined = undefined;
    public verifiedPlayers: Record<string, PlayerInfo> = {};
    public verifiedNpcs: string[] = [];
    public verifiedPets: string[] = [];
    public petOwners: Record<string, string> = {};

}

export class ServerConsoleMessage {
    
    public message: string;
    public cssClass?: string;
    public timestamp: Date;

}

export class ChatRoomLinkReceivedEventArgs {
    
    public link: string;
    public player: string;
    public server: string;

}

export class FileReadDelays {

    public readDelayMs: number = 200;
    public readErrorDelayMs: number = 1000;
    public flushDelayMs: number = 1000;

}

export class ListItemModel {

    public name: string;
    public iconCssClass?: string;
    public textCssClass?: string;

}

export class ListObjectModel {

    public listCssClass: 'background' | 'no-background' = 'background';
    public listTitle: string;
    public fontSize: number = 16;
    public fontWeight: number = 400;
    public fontFamily: string = 'Oswald';
    public textSpacing?: number;
    public items: ListItemModel[] = [];
    public bounds?: Rectangle;

}

export class RenderTokenModel {

    public triggerId: string;
    public actionId: string;
    public actionType: ActionTypes;
    public objectModel: ListObjectModel;

}

export function generateRenderToken(triggerId: string, action: TriggerAction): RenderTokenModel {
    let token = new RenderTokenModel();

    token.actionId = action.actionId;
    token.triggerId = triggerId;
    token.actionType = action.actionType;

    if ( action.actionType === ActionTypes.List ) {
        token.objectModel = new ListObjectModel();
        token.objectModel.listTitle = action.displayText;
        token.objectModel.fontSize = action.textUseCustomSize ? action.textSize : undefined;
        token.objectModel.fontFamily = action.textUseCustomFont ? action.textFont : undefined;
        token.objectModel.fontWeight = action.textUseCustomFont ? action.textWeight : undefined;
        token.objectModel.listCssClass = action.useBackground ? 'background' : 'no-background';
        token.objectModel.textSpacing = action.textUseCustomSize ? ( action.textSpacing ?? undefined ) : undefined;
        token.objectModel.items = [
            { name: 'Player 1', iconCssClass: 'fa-chevron-right', textCssClass: 'success' },
            { name: 'Player 2' },
            { name: 'Player 3' },
            { name: 'Player 4' },
            { name: 'Player 5' },
            { name: 'Player 6' },
            { name: 'Player 7' },
        ];

        if ( action.staticPosition != null ) {
            token.objectModel.bounds = action.staticPosition;
        }
    }

    return token;
}

export class TokenChangeModel {

    public actionId: string;
    public bounds: Rectangle;

}

export interface PushRecapSpellCount {
    events: number;
    assumed: number;
    /** The push value of one hit. Missing on recaps saved by older versions. */
    push?: number;
}

export interface PushRecapProc {
    /**
     * The landing message, after the name of the mob. Missing on recaps saved by older versions.
     * In the list, only text and count are set.
     */
    text?: string;
    name: string;
    /** The spells the landing message can belong to. Missing on recaps saved by older versions. */
    names?: string[];
    /** The push of one hit, or null when the landing message fits spells with different values. */
    push: number | null;
    pushMin: number | null;
    pushMax: number | null;
    count: number;
    /** On a possible proc, the first spells with no push that use the same message. */
    alsoNames?: string[];
    /** On a possible proc, how many spells with no push use the same message. */
    alsoCount?: number;
}

export interface PushRecapNpcAbility {
    actor: string;
    name: string;
    count: number;
    push: number;
}

export interface PushRecapPlayerSummary {
    name: string;
    events: number;
    assumed: number;
    pushValue: number;
    spells: Record<string, PushRecapSpellCount>;
}

export interface PushRecapSummary {
    id: string;
    savedAt: string;
    characterName: string;
    mob: string;
    killTime: string;
    fightSeconds: number;
    damageTaken: number;
    named: boolean;
    events: number;
    assumed: number;
    pushValue: number;
    topPusher: string | null;
    /** Only on a recap fetched by id, not in the list. */
    players?: PushRecapPlayerSummary[];
    /** The procs are only on a recap fetched by id, and not on recaps saved by older versions. */
    unattributed: { events: number, pushValue: number, procs?: PushRecapProc[], possibleEvents?: number, possible?: PushRecapProc[] };
    /** The NPC abilities are only on a recap fetched by id, and not on older saved recaps. */
    npcAbilities?: PushRecapNpcAbility[];
    /** False when no spell damage from other players was in the log. Missing on older recaps. */
    othersSeen?: boolean;
    /** True when the fight may have started before the part of the log that was read. */
    startsAtLogEdge?: boolean;
    /** True when the part of the log that was read began at the start of the log. */
    reachedStart?: boolean;
    /** When the fight started, as an ISO date that holds the log's clock as UTC. */
    fightStart?: string;
    /**
     * Every counted hit: seconds into the fight, kind (0 hit, 1 assumed cast, 2 proc,
     * 3 possible proc), index in players or -1, spell name or index in timelineTexts, push.
     * Only on a recap fetched by id, and not on older saved recaps.
     */
    timeline?: [ number, number, number, string | number, number ][];
    /** The landing messages the timeline refers to. */
    timelineTexts?: string[];
    /** True when a long fight had entries left out of the timeline. */
    timelineTruncated?: boolean;
}

export interface PushScanProgress {
    bytes: number;
    total: number;
    kills: number;
}










/**
 * What the file dialog of the scan gave back.  It never holds the path,
 * because the main process keeps that.
 */
export interface PushScanPickedFile {
    picked: boolean;
    cancelled: boolean;
    fileName: string;
    characterName: string;
    pickId: number | null;
    message: string;
}










export interface PushScanStatus extends PushScanProgress {
    status: 'idle' | 'running' | 'done' | 'cancelled' | 'error';
    characterId: string | null;
    characterName: string | null;
    logFileName: string | null;
    pickId: number | null;
    minDamage: number;
    capped: boolean;
    resumed: boolean;
    elapsedMs: number;
    message: string;
}

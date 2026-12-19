import { Component, Input } from '@angular/core';
import { TriggerAction, TriggerFeature, TriggerFeatures } from 'src/app/core.model';

/**
 * Chooses which feature a Features action runs.
 */
@Component( {
    selector: 'app-trigger-action-features',
    templateUrl: 'trigger-action-features.component.html',
    styleUrls: [ 'trigger-action-features.component.scss' ]
} )
export class TriggerActionFeaturesComponent {

    @Input() public action: TriggerAction;

    public features: TriggerFeature[] = TriggerFeatures;

    constructor() { }










    /**
     * The key of the chosen feature. A missing key reads as '' (Death Recap), like the log watcher.
     */
    public get selectedFeatureKey(): string {
        return this.action.featureKey ?? '';
    }










    /**
     * Stores the chosen feature. Death Recap removes the key, so triggers made before the key
     * existed and triggers that pick Death Recap look the same.
     *
     * @param featureKey The key of the chosen feature.
     */
    public set selectedFeatureKey( featureKey: string ) {
        if ( featureKey === '' ) {
            delete this.action.featureKey;
        } else {
            this.action.featureKey = featureKey;
        }
    }










    /**
     * Returns the chosen feature. Returns undefined when this version does not know the key,
     * because a newer Nag shared it. The action then runs nothing.
     */
    public get selectedFeature(): TriggerFeature | undefined {
        return this.features.find( feature => feature.key === this.selectedFeatureKey );
    }

}

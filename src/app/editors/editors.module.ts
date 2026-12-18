import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MaterialModule } from '../material.module';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { FormInputModule } from '../form-inputs/form-inputs.module';
import { ContextMenuModule } from '../context-menu/context-menu.module';

// Component imports
import { ConditionsComponent } from './conditions/conditions.component';
import { CapturePhrasesComponent } from './capture-phrases/capture-phrases.component';
import { PhrasesComponent } from './phrases/phrases.component';
import { TriggerActionCounterComponent } from './trigger-action-counter/trigger-action-counter.component';
import { TriggerActionTimerComponent } from './trigger-action-timer/trigger-action-timer.component';
import { TriggerActionDotTimerComponent } from './trigger-action-dotTimer/trigger-action-dotTimer.component';
import { TriggerActionAudioComponent } from './trigger-action-audio/trigger-action-audio.component';
import { TriggerActionClipboardComponent } from './trigger-action-clipboard/trigger-action-clipboard.component';
import { TriggerActionDisplayTextComponent } from './trigger-action-displayText/trigger-action-displayText.component';
import { TriggerActionStoreVariableComponent } from './trigger-action-storeVariable/trigger-action-storeVariable.component';
import { TriggerActionClearVariableComponent } from './trigger-action-clearVariable/trigger-action-clearVariable.component';
import { TriggerActionSpeakComponent } from './trigger-action-speak/trigger-action-speak.component';
import { TriggerActionsComponent } from './trigger-actions/trigger-actions.component';
import { TriggerClassesComponent } from './trigger-classes/trigger-classes.component';
import { StylePropertiesComponent } from './style-properties/style-properties.component';
import { TriggerActionDeathRecapComponent } from './trigger-action-death-recap/trigger-action-death-recap.component';
import { WebComponentsModule } from '../web-components/web-components.module';
import { CoreModule } from '../core/core.module';
import { TriggerActionScreenGlowComponent } from './trigger-action-screen-glow/trigger-action-screen-glow.component';
import { TriggerActionStopwatchComponent } from './trigger-action-stopwatch/trigger-action-stopwatch.component';
import { PreviewBackgroundComponent } from './preview-background/preview-background.component';
import { TimerOverlayPreviewComponent } from './timer-overlay-preview/timer-overlay-preview.component';
import { TriggerActionListComponent } from './trigger-action-list/trigger-action-list.component';
import { TriggerHotkeysComponent } from './trigger-hotkeys/trigger-hotkeys.component';
import { PipesModule } from '../pipes/pipes.module';

@NgModule({
    imports: [
        BrowserModule,
        FormsModule,
        ReactiveFormsModule,
        MaterialModule,
        CoreModule,
        BrowserAnimationsModule,
        FormInputModule,
        ContextMenuModule,
        WebComponentsModule,
        PipesModule,
    ],
    exports: [
        ConditionsComponent,
        CapturePhrasesComponent,
        PhrasesComponent,
        TriggerClassesComponent,
        TriggerActionCounterComponent,
        TriggerActionTimerComponent,
        TriggerActionDotTimerComponent,
        TriggerActionAudioComponent,
        TriggerActionClipboardComponent,
        TriggerActionDisplayTextComponent,
        TriggerActionStoreVariableComponent,
        TriggerActionClearVariableComponent,
        TriggerActionSpeakComponent,
        TriggerActionsComponent,
        StylePropertiesComponent,
        TriggerActionDeathRecapComponent,
        TriggerActionScreenGlowComponent,
        TriggerActionStopwatchComponent,
        PreviewBackgroundComponent,
        TimerOverlayPreviewComponent,
        TriggerHotkeysComponent,
    ],
    declarations: [
        ConditionsComponent,
        CapturePhrasesComponent,
        PhrasesComponent,
        TriggerClassesComponent,
        TriggerActionCounterComponent,
        TriggerActionTimerComponent,
        TriggerActionDotTimerComponent,
        TriggerActionAudioComponent,
        TriggerActionClipboardComponent,
        TriggerActionDisplayTextComponent,
        TriggerActionStoreVariableComponent,
        TriggerActionClearVariableComponent,
        TriggerActionSpeakComponent,
        TriggerActionsComponent,
        StylePropertiesComponent,
        TriggerActionDeathRecapComponent,
        TriggerActionScreenGlowComponent,
        TriggerActionStopwatchComponent,
        PreviewBackgroundComponent,
        TriggerActionListComponent,
        TimerOverlayPreviewComponent,
        TriggerHotkeysComponent,
    ],
    providers: [],
})
export class EditorsModule { }

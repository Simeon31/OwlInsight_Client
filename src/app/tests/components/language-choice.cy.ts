import {HumanAnalysisComponent} from '../../Components/human-analysis.component';
import * as cypress from 'cypress';
import {provideRouter} from '@angular/router';
import { mount } from 'cypress/angular';
import {ProgrammingAnalysisComponent} from '../../Components/programming-analysis.component';

describe('Language option texts', () => {
  it("Human Language option text", () => {
    mount(HumanAnalysisComponent, {
      providers: [
        provideRouter([])
      ]
    })
    cy.get('[data-cy=human-language]').should('contain.text', "English")
  })
  it("Programming Language option text", () => {
    mount(ProgrammingAnalysisComponent, {
      providers: [
        provideRouter([])
      ]
    })
    cy.get('[data-cy=programming-language]').should('contain.text', "Java")
  })
})

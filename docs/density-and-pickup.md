# Where to test shared parcel delivery in Hamm

## Two additional areas to investigate

Hamm-Norden and Hamm-Westen are the strongest additional candidates on residential density after Mitte, where the simulator already has an Hbf hub. Table 15 of Hamm’s 2025 family report compares nine *Sozialräume*. Its density column uses **2022** data, although the surrounding mobility survey took place in 2024. The city distinguishes these planning areas from its seven political districts. Norden spans parts of Bockum-Hövel and Heessen, while Westen spans parts of Mitte, Herringen and Pelkum. Use the figures to shortlist areas and then measure demand on actual streets. [Hamm family report, printed p. 80](https://www.hamm.de/fileadmin/user_upload/Medienarchiv_neu/Dokumente/Stabsstelle_Familienfreundlichste_Stadt/Familienbericht_2025.pdf#page=84) · [City explanation of boundaries](https://www.hamm.de/gesellschaft-soziales-gesundheit/stadtteilarbeit/sozialraeume)

| Social area | Residents/km² | Proposed test |
|---|---:|---|
| Mitte | 3,366 | Keep Hamm Hbf as the central comparison. Separate residents served by bike from commuters collecting at the station. |
| Norden | 2,261 | Test a bike base along Sorauer Straße near the Stadtteilzentrum at number 14. Measure the roads and crossings needed to reach northern households. |
| Westen | 1,913 | Test a base along Wilhelmstraße near the Stadtteilzentrum at number 21. Ask DHL Paketshop 434 at number 54 whether a timed, sealed handoff could work. |
| Bockum-Hövel | 922 | Reserve candidate if enrolled parcel volumes justify another feeder stop. |
| Herringen | 887 | Compare demand on individual streets before adding a hub. |
| Heessen | 698 | Keep the market pilot as a comparison for a locally concentrated round in a less dense area. |
| Uentrop / Pelkum / Rhynern | 600 / 535 / 308 | Check for local clusters if carrier manifest data become available. |

The city confirms both community-centre addresses. DHL identifies the staffed shop on Wilhelmstraße and lists its consumer parcel services. The hub proposals assume a separate operating space nearby. Lease availability, access for vans and cargo bikes, package storage, carrier custody agreements, session capacity and actual volume need confirmation at each site. A second site close to Hbf could duplicate coverage. Compare the *additional* customers reached per extra feeder kilometre before choosing Westen. [City list of centres](https://www.hamm.de/gesellschaft-soziales-gesundheit/stadtteilarbeit/stadtteilzentren) · [DHL Paketshop 434](https://www.dhl.de/de/privatkunden/dhl-standorte-finden.html?isFeedbackDeeplink=true&objectid=4306663&template=locationdetail)

## School collection

Offer a small parcel to an adult who already walks, cycles or drives to collect a child. Batch the parcels at a collection point on that adult’s normal approach. Deliver before dismissal and use a separate service entrance or off-site locker so the van avoids pupil traffic. Keep doorstep service available when the adult will miss pickup or the parcel is awkward to carry. Hamm’s Kettelerschule, for example, directs cars to short stopping areas near Heithofer Allee and describes supervised walking groups. That local guidance makes the location of the handoff important. School participation and permission to use any site remain open. [Kettelerschule’s travel guidance](https://www.ketteler.schulnetz.hamm.de/images/Dokumente/2021-2022/Elternbrief_Parkplatz.pdf)

Demand for this specific service in Hamm is unknown. A London experiment found that 83% of participants who selected collection said they would use active travel. These were stated intentions in a selected group. Count actual trips and detours during the pilot. Record whether the parcel caused someone who normally walks to drive instead. [Centre for London, original study, p. 30](https://centreforlondon.org/wp-content/uploads/2022/12/Centre-for-London-Active-Last-Mile.pdf#page=30)

## Workplace collection

The Technisches Rathaus on Gustav-Heinemann-Straße 10 is a centrally located office example. A participating employer could receive one batch in a reception area or locker before employees finish their shifts. Offer pickup on days the recipient will attend in person. Record handling minutes and overflow so that moving work to reception does not disappear from the cost comparison. [City address and access plan](https://www.hamm.de/fileadmin/user_upload/Medienarchiv_neu/Dokumente/Verkehr/Anfahrtsplan_TR.pdf)

A University of Washington pilot tested a shared locker in Seattle’s 62-storey municipal office tower. Its reported 78% reduction concerned delivery time inside that building. Only one locker-only round qualified for the time comparison. The study supports measuring unloading, walking and handoff time separately. Its percentage would be a poor forecast for a Hamm van route or citywide emissions. [Urban Freight Lab pilot report, pp. 14–15](https://www.urbanfreightlab.com/wp-content/uploads/2023/04/Final-50-Feet-Common-Carrier-Locker-Pilot-Report.pdf#page=15)

## Hamm Hbf Paketstation for missed deliveries

A carrier-neutral Paketstation at Willy-Brandt-Platz would give the van somewhere to leave a parcel when nobody answers the door. In **Hbf Paketstation (missed deliveries)**, the van tries every doorstep as usual. A parcel marked *not home* stays on board and goes into the locker later in the same round. Parcels whose recipients chose station pickup go straight into the locker. The baseline is the same doorstep round plus a second attempt that succeeds. By default the second attempt joins the next day's round and costs the average doorstep kilometres per stop. Choose *Dedicated second run* for the upper bound.

The playback shows the failed attempts, the locker stop, and each recipient taking the parcel home from Hamm Hbf after the van has loaded it. Office and Hamm Hbf collection show recipient trips from their handover points. Those trips count as extra driving only through the *extra recipient driving* setting, because a commuter who passes the station or works at the office would make the trip anyway. The school scenarios shown in the historical comparisons below have been removed from the live simulator.

Locker rent, carrier agreements and the share of recipients who actually collect within the storage period are outside the model. Use the Paketstation cost field to test a per-parcel fee.

## Reading the simulation

For the same six example parcels and zero extra recipient driving, the following are modeled savings against one coordinator delivering the same parcels to their doors. Small changes in which households opt in can remove an entire van stop or leave the driver visiting the same building anyway.

| Collection scenario | Parcels collected | Van distance saved | Modeled cost saved | Operating CO₂ saved | Driver time saved |
|---|---:|---:|---:|---:|---:|
| School | 2 | 1.06 km | €0.69 | 0.26 kg | 2.3 minutes |
| Office | 3 | 2.54 km | €1.65 | 0.61 kg | 5.4 minutes |
| Hamm Hbf | 2 | 0.54 km | €0.35 | 0.13 kg | 1.3 minutes |
| School + Hamm Hbf | 4 | 1.60 km | €1.04 | 0.39 kg | 3.7 minutes |
| Hbf Paketstation¹ | 4 | 6.54 km | €4.25 | 1.58 kg | 13.3 minutes |

¹ Two parcels after a missed delivery and two by choice, compared with doorstep delivery plus second attempts in the next round. With a dedicated second run, the saving rises to 12.48 km, €8.11, 3.01 kg and 24.4 minutes.

Recipient travel can reverse the result. At the app's car assumptions (6 L/100 km × 2.31 kg CO₂/L ≈ **0.139 kg CO₂ per extra car-km**), the school example loses its emissions benefit after about **1.8 additional car-km in total** across the two collections. The office example breaks even at roughly **4.4 additional car-km** across three, and the Paketstation example at about **11 car-km** across four. These are sensitivity calculations using rounded totals. Count only the additional distance caused by collection, including the return leg of a dedicated journey. Also count any commute that switches from walking to driving. Niemeijer and Buijs combine delivery routing with observed pickup travel choices and identify this tradeoff explicitly. [Original research, 2023](https://doi.org/10.1016/j.rser.2023.113630)

## What to measure before choosing a site

1. Compare candidate hubs using the same week of anonymised destinations. Count parcels within a realistic bike-road catchment, overlap with other hubs, feeder kilometres, bike rounds, and doorstep fallbacks.
2. Compare school and workplace collection on matched weekdays with the same eligible households. Record attendance, accepted parcels, missed collections, returns, additional car travel, and time recipients spend collecting.
3. Measure paid driver and host minutes, storage costs, bike operation and failed handoffs. Record both total worker minutes and when the last parcel reaches the recipient. A shorter van shift can coexist with a later pickup.
4. Report days on which the operation loses money or increases emissions. A low-volume day tests whether a fixed hub fee or additional feeder stop overwhelms the savings. A school holiday or remote-work day tests whether the pickup offer remains useful.

#if WITH_DEV_AUTOMATION_TESTS

#include "Misc/AutomationTest.h"
#include "Camera/CameraComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "GameFramework/SpringArmComponent.h"
#include "Gameplay/VidaLocaCasinoStation.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaCombatTypes.h"
#include "Gameplay/VidaLocaExplorationSubsystem.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "UI/VidaLocaHUD.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaThirdPersonTest,
	"VidaLoca.Native.ThirdPersonCameraAndCharacter",
	EAutomationTestFlags_ApplicationContextMask | EAutomationTestFlags::ProductFilter)

bool FVidaLocaThirdPersonTest::RunTest(const FString& Parameters)
{
	AVidaLocaCharacter* CDO = GetMutableDefault<AVidaLocaCharacter>();
	TestNotNull(TEXT("Character CDO exists"), CDO);
	TestNotNull(TEXT("Third-person CameraBoom exists"), CDO->CameraBoom.Get());
	TestNotNull(TEXT("Third-person FollowCamera exists"), CDO->FollowCamera.Get());
	TestTrue(TEXT("GTA VI default arm length >= 250 cm"), CDO->DefaultArmLength >= 250.0f);
	TestTrue(TEXT("Aim arm length zooms closer"), CDO->AimArmLength < CDO->DefaultArmLength);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaMeleeAndMetricsTest,
	"VidaLoca.Native.MeleeAndCombatMetrics",
	EAutomationTestFlags_ApplicationContextMask | EAutomationTestFlags::ProductFilter)

bool FVidaLocaMeleeAndMetricsTest::RunTest(const FString& Parameters)
{
	const TArray<FVidaLocaWeaponSpec> Arsenal = FVidaLocaWeaponSpec::BuildDefaultArsenal();
	TestTrue(TEXT("Arsenal has 6 slots (Unarmed + 4 weapons + 1 hidden Legendary)"), Arsenal.Num() == 6);
	TestEqual(TEXT("Slot 0 is Unarmed melee"), Arsenal[0].Category, EVidaLocaWeaponCategory::Unarmed);
	TestTrue(TEXT("Legendary slot starts locked for discovery"), !Arsenal[5].bUnlocked && Arsenal[5].bIsLegendary);
	TestTrue(TEXT("Shotgun fires 6 pellets"), Arsenal[4].PelletCount == 6);
	TestTrue(TEXT("Real stability and handling metrics populated"), Arsenal[1].Stability > 0.0f && Arsenal[1].Handling > 0.0f);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaExplorationFogTest,
	"VidaLoca.Native.ExplorationFogAndSecrets",
	EAutomationTestFlags_ApplicationContextMask | EAutomationTestFlags::ProductFilter)

bool FVidaLocaExplorationFogTest::RunTest(const FString& Parameters)
{
	UVidaLocaExplorationSubsystem* Expl = NewObject<UVidaLocaExplorationSubsystem>();
	TestNotNull(TEXT("Exploration subsystem created"), Expl);
	TestEqual(TEXT("Starts at 0% explored"), Expl->GetExploredPercent(TEXT("TestMap")), 0.0f);

	const int32 Newly = Expl->RevealAroundLocation(TEXT("TestMap"), FVector::ZeroVector, 900.0f);
	TestTrue(TEXT("Revealing cells increases explored count"), Newly > 0 && Expl->GetExploredPercent(TEXT("TestMap")) > 0.0f);

	TestTrue(TEXT("First secret claim succeeds"), Expl->RegisterSecretDiscovery(TEXT("sec_1"), TEXT("El Cid"), TEXT("+Arma")));
	TestFalse(TEXT("Duplicate secret claim blocked"), Expl->RegisterSecretDiscovery(TEXT("sec_1"), TEXT("El Cid"), TEXT("+Arma")));
	TestEqual(TEXT("Secret count is 1"), Expl->GetDiscoveredSecretsCount(), 1);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaDiegeticPhoneTest,
	"VidaLoca.Native.DiegeticSmartphoneMenu",
	EAutomationTestFlags_ApplicationContextMask | EAutomationTestFlags::ProductFilter)

bool FVidaLocaDiegeticPhoneTest::RunTest(const FString& Parameters)
{
	AVidaLocaHUD* Hud = NewObject<AVidaLocaHUD>();
	TestNotNull(TEXT("HUD instance created"), Hud);
	TestFalse(TEXT("Smartphone starts closed"), Hud->IsPhoneVisible());

	Hud->TogglePhonePanel();
	TestTrue(TEXT("Smartphone opens on toggle"), Hud->IsPhoneVisible());
	TestEqual(TEXT("Opens on Home 3x3 grid"), Hud->GetPhoneScreen(), EVidaLocaPhoneScreen::Home);

	Hud->SetPhoneScreen(EVidaLocaPhoneScreen::MapGps);
	TestEqual(TEXT("Switches to Map/GPS app"), Hud->GetPhoneScreen(), EVidaLocaPhoneScreen::MapGps);

	Hud->SetPhoneScreen(EVidaLocaPhoneScreen::Settings);
	TestEqual(TEXT("Switches to Settings app"), Hud->GetPhoneScreen(), EVidaLocaPhoneScreen::Settings);

	Hud->TogglePhonePanel();
	TestFalse(TEXT("Smartphone closes cleanly"), Hud->IsPhoneVisible());
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaCasinoStationTest,
	"VidaLoca.Native.CasinoStationArchitecture",
	EAutomationTestFlags_ApplicationContextMask | EAutomationTestFlags::ProductFilter)

bool FVidaLocaCasinoStationTest::RunTest(const FString& Parameters)
{
	AVidaLocaCasinoStation* Station = GetMutableDefault<AVidaLocaCasinoStation>();
	TestNotNull(TEXT("Casino station CDO exists"), Station);
	TestNotNull(TEXT("TableCamera exists for seated zoom"), Station->TableCamera.Get());
	TestNotNull(TEXT("InteractionSphere exists for walk-up prompt"), Station->InteractionSphere.Get());
	TestNotNull(TEXT("SeatAnchor exists"), Station->SeatAnchor.Get());
	TestFalse(TEXT("SlotMachine is not a door"), Station->IsDoorStation());
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaVehicleFeelTest,
	"VidaLoca.Native.VehicleFeelAndPoliceSiren",
	EAutomationTestFlags_ApplicationContextMask | EAutomationTestFlags::ProductFilter)

bool FVidaLocaVehicleFeelTest::RunTest(const FString& Parameters)
{
	AVidaLocaVehiclePawn* CDO = GetMutableDefault<AVidaLocaVehiclePawn>();
	TestNotNull(TEXT("Vehicle CDO exists"), CDO);
	TestNotNull(TEXT("Vehicle SpringArm exists"), CDO->SpringArm.Get());
	TestNotNull(TEXT("VehicleCamera exists"), CDO->VehicleCamera.Get());
	TestTrue(TEXT("MaxVehicleFov > BaseVehicleFov"), CDO->GetMaxVehicleFov() > CDO->GetBaseVehicleFov());
	TestTrue(TEXT("Vehicle FOV range sane (60..110)"), CDO->GetBaseVehicleFov() >= 60.0f && CDO->GetMaxVehicleFov() <= 110.0f);
	TestTrue(TEXT("Initial SpeedKmh is non-negative"), CDO->GetSpeedKmh() >= 0.0f);

	AVidaLocaVehiclePawn* CivVeh = NewObject<AVidaLocaVehiclePawn>();
	TestNotNull(TEXT("Civilian transient vehicle created"), CivVeh);
	CivVeh->bIsPoliceCruiser = false;
	CivVeh->ToggleSiren();
	TestFalse(TEXT("Civilian vehicle does not activate police siren"), CivVeh->bSirenActive);

	AVidaLocaVehiclePawn* PoliceVeh = NewObject<AVidaLocaVehiclePawn>();
	TestNotNull(TEXT("Police transient vehicle created"), PoliceVeh);
	PoliceVeh->bIsPoliceCruiser = true;
	PoliceVeh->ToggleSiren();
	TestTrue(TEXT("Police cruiser activates siren safely without world"), PoliceVeh->bSirenActive);
	PoliceVeh->ToggleSiren();
	TestFalse(TEXT("Police cruiser toggles siren back off safely"), PoliceVeh->bSirenActive);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaCharacterAnimAndCombatTest,
	"VidaLoca.Native.CharacterAnimAndCombatSafety",
	EAutomationTestFlags_ApplicationContextMask | EAutomationTestFlags::ProductFilter)

bool FVidaLocaCharacterAnimAndCombatTest::RunTest(const FString& Parameters)
{
	AVidaLocaCharacter* CDO = GetMutableDefault<AVidaLocaCharacter>();
	TestNotNull(TEXT("Character CDO exists"), CDO);
	TestNotNull(TEXT("Character skeletal mesh component exists"), CDO->GetMesh());
	TestNotNull(TEXT("EquippedWeaponMesh exists"), CDO->EquippedWeaponMesh.Get());
	TestFalse(TEXT("WeaponSocketName is non-empty"), CDO->WeaponSocketName.IsNone());

	// Must never crash or assert on CDO / worldless context.
	CDO->ResolveBestAnimBlueprint();

	AVidaLocaCharacter* Char = NewObject<AVidaLocaCharacter>();
	TestNotNull(TEXT("Transient character created"), Char);
	Char->ResolveBestAnimBlueprint();
	TestTrue(TEXT("Interaction prompt safe without world"), Char->GetInteractionPrompt().IsEmpty());

	Char->EquipWeaponSlot(1);
	TestEqual(TEXT("Default active slot 1 is Pistol"), Char->EquippedWeaponType, FString(TEXT("PISTOL")));
	Char->EquipWeaponSlot(5);
	TestEqual(TEXT("Locked legendary slot does not equip prematurely"), Char->EquippedWeaponType, FString(TEXT("PISTOL")));

	Char->UnlockLegendaryWeapon(TEXT("El Cid QA"), 5.0f);
	TestEqual(TEXT("Legendary unlock switches active weapon to LEGENDARY"), Char->EquippedWeaponType, FString(TEXT("LEGENDARY")));
	TestEqual(TEXT("Legendary display name updated"), Char->EquippedWeaponName, FString(TEXT("El Cid QA")));
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaWeaponReloadAndBloomTest,
	"VidaLoca.Native.WeaponReloadAndBloomBounds",
	EAutomationTestFlags_ApplicationContextMask | EAutomationTestFlags::ProductFilter)

bool FVidaLocaWeaponReloadAndBloomTest::RunTest(const FString& Parameters)
{
	const TArray<FVidaLocaWeaponSpec> Arsenal = FVidaLocaWeaponSpec::BuildDefaultArsenal();
	TSet<FString> SeenIds;
	for (const FVidaLocaWeaponSpec& Spec : Arsenal)
	{
		TestFalse(TEXT("WeaponId is non-empty"), Spec.WeaponId.IsEmpty());
		TestFalse(TEXT("WeaponId is unique"), SeenIds.Contains(Spec.WeaponId));
		SeenIds.Add(Spec.WeaponId);
		TestTrue(TEXT("Cooldown >= 0"), Spec.FireCooldownSec >= 0.0f);
		TestTrue(TEXT("MaxBloomDeg >= BaseSpreadDeg"), Spec.MaxBloomDeg >= Spec.BaseSpreadDeg);
		TestTrue(TEXT("MagSize >= 0"), Spec.MagSize >= 0);
		TestTrue(TEXT("MaxReserveAmmo >= 0"), Spec.MaxReserveAmmo >= 0);
		TestTrue(TEXT("PelletCount >= 1"), Spec.PelletCount >= 1);
	}
	return true;
}

#endif // WITH_DEV_AUTOMATION_TESTS

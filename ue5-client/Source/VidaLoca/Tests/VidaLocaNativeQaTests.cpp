#if WITH_DEV_AUTOMATION_TESTS

#include "Misc/AutomationTest.h"
#include "Camera/CameraComponent.h"
#include "GameFramework/SpringArmComponent.h"
#include "Gameplay/VidaLocaCasinoStation.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaCombatTypes.h"
#include "Gameplay/VidaLocaExplorationSubsystem.h"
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

#endif // WITH_DEV_AUTOMATION_TESTS
